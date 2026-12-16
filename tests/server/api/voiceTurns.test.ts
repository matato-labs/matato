import { webPrompt } from '../../support/sessions/fixtures.ts';
import { promptsFor, snapshot, submitPrompt } from '../../support/bots/fixtures.ts';
import { createConversation, test } from '../../support/fixtures.ts';

test('a call gives the written session one durable summary, without running a written turn', async ({
  bed,
  expect,
}) => {
  const { session, agent } = await createConversation(bed);
  const parent = `/api/ui/sessions/${session.id}`;
  await bed.json(`/api/ui/agents/${agent.id}`, {
    method: 'PATCH',
    json: { model: 'mock/travel', thinking_level: 'high' },
  });
  const call = await bed.json<{ id: string }>(`${parent}/calls`, { method: 'POST' });
  const path = `/api/ui/sessions/${call.id}`;
  expect(call).toMatchObject({ decisions: true });
  const recap = 'The traveler chose the train. Tickets still need to be booked.';
  bed.pi.configure({
    sessions: { [call.id]: { turns: [{ text: 'Take the U2.' }, { text: recap }] } },
    turns: [{ text: 'Tomorrow.' }],
  });
  const events = await bed.events(session.id);
  await events.waitFor((frame) => frame.type === 'snapshot');
  const url = `/voice/${crypto.randomUUID()}`;
  const speak = { method: 'PUT', json: { message: 'Which train?' } };
  expect((await bed.request(parent + url, speak)).status).toBe(409);
  expect((await bed.request(path + url, speak)).status).toBe(202);
  expect(await bed.json(path + url + '?wait=1')).toMatchObject({ reply: 'Take the U2.' });
  expect((await snapshot(bed, session.id)).view.messages).toEqual([]);
  expect(await bed.json('/api/ui/sessions')).toMatchObject({
    total: 1,
    sessions: [{ id: session.id }],
  });
  expect(
    await bed.json('/api/ui/sessions', { method: 'POST', json: { agent_id: agent.id } }),
  ).toMatchObject({ session: { id: session.id } });
  expect((await bed.request(`${path}/calls`, { method: 'POST' })).status).toBe(404);

  const end = () => bed.request(`${path}/hang-up`, { method: 'POST' });
  expect((await end()).status).toBe(204);
  expect((await end()).status).toBe(204);
  expect((await bed.request(`${path}/voice/${crypto.randomUUID()}`, speak)).status).toBe(409);
  const update = await events.waitFor(
    (frame) => frame.type === 'snapshot' && frame.view.messages.length === 1,
  );
  expect(update).toMatchObject({
    view: { messages: [{ role: 'custom', content: `**Voice call summary**\n\n${recap}` }] },
  });
  expect(promptsFor(bed, session.id)).toHaveLength(0);
  expect(promptsFor(bed, call.id)).toHaveLength(2);
  const starts = () => bed.pi.records().filter((record) => record.type === 'start');
  expect(starts()).toMatchObject([
    {
      sessionId: call.id,
      args: expect.arrayContaining(['--model', 'openai-codex/gpt-6.2-sol', '--thinking', 'low']),
    },
  ]);
  await expect.poll(async () => (await snapshot(bed, call.id)).view.status).toBe('stopped');
  expect((await bed.request(`${path}/open`, { method: 'POST' })).status).toBe(409);
  expect(
    (await bed.request(`${path}/command`, { method: 'POST', json: { type: 'abort' } })).status,
  ).toBe(409);
  expect((await snapshot(bed, call.id)).view.status).toBe('stopped');
  await bed.restart();
  expect((await snapshot(bed, session.id)).view.messages).toHaveLength(1);
  await submitPrompt(bed, session.id, 'When should I book?');
  await expect.poll(async () => (await snapshot(bed, session.id)).view.messages).toHaveLength(3);
  expect(starts().at(-1)).toMatchObject({
    sessionId: session.id,
    args: expect.arrayContaining(['--model', 'mock/travel', '--thinking', 'high']),
  });
  const followUp = promptsFor(bed, session.id)[0].message;
  expect(followUp).toContain(recap);
  expect(followUp).not.toContain('Which train?');
  expect(followUp).not.toContain('Take the U2.');
  await submitPrompt(bed, session.id, 'Thanks.');
  await expect.poll(async () => (await snapshot(bed, session.id)).view.messages).toHaveLength(5);
  expect(promptsFor(bed, session.id)[1].message).toBe(webPrompt('Thanks.'));
  expect(
    (await bed.request(`/api/ui/agents/${agent.id}/reset-session`, { method: 'POST' })).status,
  ).toBe(204);
  expect((await snapshot(bed, session.id)).view.messages).toEqual([]);
});

test('ending an empty call does not start a worker or post a summary', async ({ bed, expect }) => {
  const { session, agent } = await createConversation(bed);
  const call = await bed.json<{ id: string }>(`/api/ui/sessions/${session.id}/calls`, {
    method: 'POST',
  });
  expect(
    (await bed.request(`/api/ui/sessions/${call.id}/hang-up`, { method: 'POST' })).status,
  ).toBe(204);
  expect((await snapshot(bed, session.id)).view.messages).toEqual([]);
  expect(bed.pi.records()).toEqual([]);
  expect(
    (await bed.request(`/api/ui/agents/${agent.id}/reset-session`, { method: 'POST' })).status,
  ).toBe(204);
  expect(await bed.json('/api/ui/sessions?archived=true')).toMatchObject({ total: 0 });
});

test('ending during an approval neither approves the action nor replays it after restart', async ({
  bed,
  expect,
}) => {
  const { session, agent } = await createConversation(bed);
  const parent = `/api/ui/sessions/${session.id}`;
  const call = await bed.json<{ id: string }>(`${parent}/calls`, { method: 'POST' });
  const path = `/api/ui/sessions/${call.id}`;
  bed.pi.configure({
    turns: [
      {
        hold: true,
        events: [
          { type: 'extension_ui_request', method: 'confirm', title: 'Book now?', id: 'booking' },
        ],
      },
    ],
  });
  expect(
    (
      await bed.request(`${path}/command`, {
        method: 'POST',
        json: { type: 'prompt', message: 'Typed prompt' },
      })
    ).status,
  ).toBe(409);
  const voice = `${path}/voice/${crypto.randomUUID()}`;
  expect(
    (await bed.request(voice, { method: 'PUT', json: { message: 'Book a ticket.' } })).status,
  ).toBe(202);
  await expect.poll(async () => (await snapshot(bed, call.id)).view.dialog?.id).toBe('booking');
  await bed.request(`${path}/hang-up`, { method: 'POST' });
  await expect.poll(async () => (await snapshot(bed, call.id)).view.status).toBe('stopped');
  expect(await bed.json(voice)).toMatchObject({ status: 'cancelled' });
  await bed.restart();
  expect(promptsFor(bed, call.id)).toHaveLength(1);
  expect((await snapshot(bed, session.id)).view.messages).toEqual([
    {
      role: 'custom',
      content: expect.stringContaining('unfinished actions'),
      timestamp: expect.any(Number),
    },
  ]);
  await bed.request(`/api/ui/agents/${agent.id}/reset-session`, { method: 'POST' });
  expect((await snapshot(bed, session.id)).view.messages).toEqual([]);
});

test('voice uses a separate queue and cannot bypass a pending approval', async ({
  bed,
  expect,
}) => {
  const { session } = await createConversation(bed);
  const parent = `/api/ui/sessions/${session.id}`;
  const call = await bed.json<{ id: string }>(`${parent}/calls`, { method: 'POST' });
  bed.pi.configure({
    sessions: { [session.id]: { turns: [{ text: 'Which city?' }, { text: 'Berlin at noon.' }] } },
    turns: [
      {
        hold: true,
        text: 'The booking is confirmed.',
        events: [
          { type: 'tool_execution_start', toolCallId: 'trip', toolName: 'book', args: {} },
          {
            type: 'extension_ui_request',
            id: 'booking',
            method: 'confirm',
            title: 'Confirm booking?',
          },
        ],
      },
      { text: 'At noon.' },
    ],
  });
  const path = `/api/ui/sessions/${call.id}`;
  const submitted = await bed.request(`${parent}/command`, {
    method: 'POST',
    json: { type: 'prompt', message: 'Book the trip.' },
  });
  expect(submitted.status).toBe(204);
  await expect.poll(async () => (await snapshot(bed, session.id)).view.messages.length).toBe(2);

  const voice = `${path}/voice/${crypto.randomUUID()}`;
  const next = `${path}/voice/${crypto.randomUUID()}`;
  const submit = (message: string, url = voice) =>
    bed.request(url, { method: 'PUT', json: { message } });
  const events = await bed.events(call.id);
  const first = await submit('Berlin.');
  expect(first.status).toBe(202);
  const { turn_id } = await first.json();
  await events.waitFor((frame) => frame.type === 'change' && !!frame.change.fields?.tool_running);
  events.close();
  await expect
    .poll(async () => (await snapshot(bed, call.id)).view.dialog)
    .toMatchObject({ id: 'booking', title: 'Confirm booking?' });

  const other = await createConversation(bed, { name: 'Other' });
  expect((await bed.request(voice.replace(call.id, other.session.id))).status).toBe(404);
  expect(await bed.json(voice)).toEqual({ turn_id, status: 'waiting' });
  expect(await (await submit('Berlin.')).json()).toMatchObject({ turn_id });
  expect((await submit('Other trip')).status).toBe(409);
  expect((await submit('Yes', next)).status).toBe(409);
  expect((await bed.request(next)).status).toBe(404);

  const reconnected = await bed.events(call.id);
  expect(await reconnected.waitFor((frame) => frame.type === 'snapshot')).toMatchObject({
    view: { tool_running: true, dialog: { id: 'booking' } },
  });

  const response = await bed.request(`${path}/respond`, {
    method: 'POST',
    json: { type: 'extension_ui_response', id: 'booking', confirmed: true },
  });

  expect(response.status).toBe(204);
  await expect.poll(async () => (await snapshot(bed, call.id)).view.status).toBe('settled');
  const { view } = await snapshot(bed, call.id);
  expect(view.dialog).toBeNull();
  expect(view.messages.at(-1)).toMatchObject({
    role: 'assistant',
    content: [{ type: 'text', text: 'The booking is confirmed.' }],
  });
  const answer = { turn_id, status: 'completed', reply: 'The booking is confirmed.' };
  expect(await bed.json(voice + '?wait=1')).toEqual(answer);
  expect((await submit('When do we leave?', next)).status).toBe(202);
  expect(await bed.json(next + '?wait=1')).toMatchObject({
    status: 'completed',
    reply: 'At noon.',
  });
  await submitPrompt(bed, session.id, 'Summarize in text.');
  await expect.poll(async () => (await snapshot(bed, session.id)).view.messages.length).toBe(4);
  const spoken = (message: string) =>
    `[MATATO_PI_HOST_CONTEXT]\n{"origin":"web","voice":true}\n[/MATATO_PI_HOST_CONTEXT]\n\n${message}`;
  expect(promptsFor(bed, session.id).map((command) => command.message)).toEqual([
    webPrompt('Book the trip.'),
    webPrompt('Summarize in text.'),
  ]);
  const prompts = promptsFor(bed, call.id).map((command) => command.message);
  expect(prompts[0]).toContain('"voice":true,"writtenHistory":');
  expect(prompts[0]).toContain('Book the trip.');
  expect(prompts[0]).toContain('Which city?');
  expect(prompts[0]).toMatch(/Berlin\.$/);
  expect(prompts[1]).toBe(spoken('When do we leave?'));
  const completed = await snapshot(bed, session.id);
  await bed.restart();
  expect((await snapshot(bed, session.id)).view.messages).toEqual(completed.view.messages);
  expect(await bed.json(voice)).toEqual(answer);
});

test('streams partial speech with the same turn ID as the voice receipt', async ({
  bed,
  expect,
}) => {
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
  expect(update).toMatchObject({ change: { partial } });
  expect((await snapshot(bed, session.id)).view.partial).toMatchObject(partial);
  await bed.request(`${path}/command`, { method: 'POST', json: { type: 'abort' } });
});

test('completed voice receipts remain available when all long poll slots are in use', async ({
  bed,
  expect,
}) => {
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
