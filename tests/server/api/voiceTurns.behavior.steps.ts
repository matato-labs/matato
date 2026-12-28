import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import type { ResultOf, ScenarioWorld } from '../../support/behavior.ts';
import { eventually } from '../../support/eventually.ts';
import { snapshot } from '../../support/bots/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';

async function aVoiceTurnStreamsAPartialAnswer(this: ScenarioWorld) {
  const { bed } = this;

  const delta = 'Here is the plan. First';
  bed.pi.configure({
    turns: [
      {
        hold: true,
        events: [
          {
            type: 'message_update',
            assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta },
          },
        ],
      },
    ],
  });
  const { session: parent } = await createConversation(bed);
  const session = await bed.json<{ id: string }>(`/api/ui/sessions/${parent.id}/calls`, {
    method: 'POST',
  });
  const events = await bed.events(session.id);
  await events.waitFor((frame) => frame.type === 'snapshot');
  const path = `/api/ui/sessions/${session.id}`;
  const message = 'Plan a trip.';
  const response = await bed.request(`${path}/voice/${crypto.randomUUID()}`, {
    method: 'PUT',
    json: { message },
  });
  const { turn_id } = (await response.json()) as { turn_id: string };
  const update = await events.waitFor(
    (frame) => frame.type === 'change' && Boolean(frame.change.partial?.blocks[0]),
  );
  const partial = { turn_id, blocks: { 0: { type: 'text', content: delta } } };
  return { update, partial, bed, session, path };
}
When(
  'a voice turn streams a partial answer',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aVoiceTurnStreamsAPartialAnswer.call(this);
  },
);

Then(
  'Matato streams partial speech with the same turn ID as the voice receipt',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aVoiceTurnStreamsAPartialAnswer>) {
    const { update, partial, bed, session, path } = this.result;

    expect(update).toMatchObject({ change: { partial } });
    expect((await snapshot(bed, session.id)).view.partial).toMatchObject(partial);
    await bed.request(`${path}/command`, { method: 'POST', json: { type: 'abort' } });
  },
);

async function aVoiceReceiptCompletesWhileLongPollingIsSaturated(this: ScenarioWorld) {
  const { bed } = this;

  bed.pi.configure({ turns: [{ text: 'Berlin.' }, { hold: true }] });
  const { session: parent } = await createConversation(bed);
  const session = await bed.json<{ id: string }>(`/api/ui/sessions/${parent.id}/calls`, {
    method: 'POST',
  });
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
  return { reads, bed, complete, answer, abort, path, session };
}
When(
  'a voice receipt completes while long polling is saturated',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aVoiceReceiptCompletesWhileLongPollingIsSaturated.call(this);
  },
);

Then(
  'completed voice receipts remain available when all long poll slots are in use',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aVoiceReceiptCompletesWhileLongPollingIsSaturated>) {
    const { reads, bed, complete, answer, abort, path, session } = this.result;

    try {
      expect((await Promise.race(reads)).status).toBe(429);
      expect(await bed.json(`${complete}?wait=1`)).toEqual(answer);
    } finally {
      abort.abort();
      await Promise.allSettled(reads);
      const stop = await bed.request(`${path}/command`, {
        method: 'POST',
        json: { type: 'abort' },
      });
      expect(stop.status).toBe(204);
      await eventually(async () =>
        expect((await snapshot(bed, session.id)).view.status).toBe('settled'),
      );
    }
  },
);
