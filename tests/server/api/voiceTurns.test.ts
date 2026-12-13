import { snapshot } from '../../support/bots/fixtures.ts';
import { createConversation, test } from '../../support/fixtures.ts';

test('completed voice receipts remain available when all long poll slots are in use', async ({
  bed,
  expect,
}) => {
  bed.pi.configure({ turns: [{ text: 'Berlin.' }, { hold: true }] });
  const { session } = await createConversation(bed);
  const path = `/api/ui/sessions/${session.id}`;
  const complete = `${path}/voice/${crypto.randomUUID()}`;
  const pending = `${path}/voice/${crypto.randomUUID()}`;
  const submit = (path: string, message: string) =>
    bed.request(path, { method: 'PUT', json: { message } });

  expect((await submit(complete, 'Where?')).status).toBe(202);
  const answer = await bed.json(`${complete}?wait=1`);
  expect(answer).toMatchObject({ status: 'completed', reply: 'Berlin.' });
  expect((await submit(pending, 'When?')).status).toBe(202);

  const abort = new AbortController();
  const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(5000)]);
  const reads = Array.from({ length: 17 }, () => bed.request(`${pending}?wait=1`, { signal }));
  try {
    expect((await Promise.race(reads)).status).toBe(429);
    expect(await bed.json(`${complete}?wait=1`)).toEqual(answer);
  } finally {
    abort.abort();
    await Promise.allSettled(reads);
    const stop = await bed.request(`${path}/command`, { method: 'POST', json: { type: 'abort' } });
    expect(stop.status).toBe(204);
    await expect.poll(async () => (await snapshot(bed, session.id)).view.status).toBe('settled');
  }
});
