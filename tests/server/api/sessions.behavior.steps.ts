import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Model, SessionPage, Snapshot } from '../../../src/shared/apiTypes.ts';
import type { ResultOf, ScenarioWorld } from '../../support/behavior.ts';
import {
  confirmTurn,
  holdForConfirmation,
  promptsFor,
  snapshot,
  submitPrompt,
} from '../../support/bots/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';
import { eventually } from '../../support/eventually.ts';
import { readAnswers, unreadAgents, webPrompt } from '../../support/sessions/fixtures.ts';

async function compareConversationTimestampsOverHTTPAndWebSocket(this: ScenarioWorld) {
  const { bed } = this;

  const messages = [
    { role: 'user', content: 'Hello', timestamp: 1767604020000 },
    { role: 'assistant', content: 'Hi', timestamp: 1767604080000 },
  ];
  bed.pi.configure({ responses: { get_messages: { success: true, data: { messages } } } });
  const { session } = await createConversation(bed);

  expect(
    (await bed.request(`/api/ui/sessions/${session.id}/open`, { method: 'POST' })).status,
  ).toBe(204);

  expect((await snapshot(bed, session.id)).view.messages).toEqual(messages);
  const events = await bed.events(session.id);
  return { events, messages };
}
When(
  'I compare conversation timestamps over HTTP and WebSocket',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await compareConversationTimestampsOverHTTPAndWebSocket.call(this);
  },
);

Then(
  'HTTP and WebSocket snapshots retain user and agent message dates',
  { timeout: 45000 },
  async function (this: ResultOf<typeof compareConversationTimestampsOverHTTPAndWebSocket>) {
    const { events, messages } = this.result;

    try {
      expect(await events.waitFor((frame) => frame.type === 'snapshot')).toMatchObject({
        view: { messages },
      });
    } finally {
      events.close();
    }
  },
);

async function openAStandingConversationForARemovedBot(this: ScenarioWorld) {
  const { bed } = this;

  const { agent } = await createConversation(bed);

  const deleted = await bed.request(`/api/ui/agents/${agent.id}`, { method: 'DELETE' });
  expect(deleted.status).toBe(204);

  const response = await bed.request('/api/ui/sessions', {
    method: 'POST',
    json: { agent_id: agent.id },
  });
  return { response };
}
When(
  'I open a standing conversation for a removed bot',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await openAStandingConversationForARemovedBot.call(this);
  },
);

Then(
  'a deleted bot cannot open a standing conversation',
  { timeout: 45000 },
  async function (this: ResultOf<typeof openAStandingConversationForARemovedBot>) {
    const { response } = this.result;

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'Agent not found' });
  },
);

async function restartAfterACompletedConversationTurn(this: ScenarioWorld) {
  const { bed } = this;

  const model = { provider: 'mock', id: 'travel', name: 'Travel model' };
  bed.pi.configure({ models: [model], turns: [{ text: 'Visit Museum Island.' }] });
  const { session } = await createConversation(bed);
  const path = `/api/ui/sessions/${session.id}`;
  expect((await bed.json<{ models: Array<Model> }>('/api/ui/models')).models).toEqual([model]);

  const response = await bed.request(`${path}/command`, {
    method: 'POST',
    json: { type: 'prompt', message: 'Plan a Berlin weekend.' },
  });

  expect(response.status).toBe(204);
  await eventually(async () =>
    expect((await bed.json<Snapshot>(`${path}/snapshot`)).view.status).toBe('settled'),
  );
  const completed = await bed.json<Snapshot>(`${path}/snapshot`);
  expect(completed.view.messages).toHaveLength(2);
  expect(completed.view.messages[1]).toMatchObject({
    role: 'assistant',
    content: [{ type: 'text', text: 'Visit Museum Island.' }],
  });
  expect(completed.view.queue).toEqual({ steering: [], followUp: [] });
  expect(bed.pi.commands().filter((command) => command.type === 'prompt')).toEqual([
    expect.objectContaining({ message: expect.stringContaining('Plan a Berlin weekend.') }),
  ]);

  await bed.restart();

  const restored = await bed.json<Snapshot>(`${path}/snapshot`);
  expect(restored.view.messages).toEqual(completed.view.messages);
  expect(bed.pi.records().filter((record) => record.type === 'start')).toHaveLength(2);

  const discoveryGate = join(bed.root, 'resume-discovery');
  const discoveries = bed.pi.commands().filter((command) => command.type === 'get_state').length;
  bed.pi.configure({ discoveryGate, turns: [{ text: 'Walk in Tiergarten.' }] });
  const resumed = bed.request(`${path}/command`, {
    method: 'POST',
    json: { type: 'prompt', message: 'What else can we do?' },
  });

  try {
    await eventually(async () =>
      expect(bed.pi.commands().filter((command) => command.type === 'get_state').length).toBe(
        discoveries + 1,
      ),
    );
    const starting = await bed.json<Snapshot>(`${path}/snapshot`);
    expect(starting.view.status).toBe('starting');
    expect(starting.view.messages).toEqual(completed.view.messages);
    const events = await bed.events(session.id);
    try {
      expect(await events.waitFor((frame) => frame.type === 'snapshot')).toMatchObject({
        view: { status: 'starting', messages: completed.view.messages },
      });
    } finally {
      events.close();
    }
  } finally {
    writeFileSync(discoveryGate, '');
    expect((await resumed).status).toBe(204);
  }
  await eventually(async () =>
    expect((await bed.json<Snapshot>(`${path}/snapshot`)).view.messages).toHaveLength(4),
  );
  const history = await bed.json<Snapshot>(`${path}/snapshot`);
  return { history, completed };
}
When(
  'I restart after a completed conversation turn',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await restartAfterACompletedConversationTurn.call(this);
  },
);

Then(
  'a conversation completes a turn and retains its history after a backend restart',
  { timeout: 45000 },
  async function (this: ResultOf<typeof restartAfterACompletedConversationTurn>) {
    const { history, completed } = this.result;

    expect(history.view.messages.slice(0, 2)).toEqual(completed.view.messages);
    expect(history.view.messages[3]).toMatchObject({
      role: 'assistant',
      content: [{ type: 'text', text: 'Walk in Tiergarten.' }],
    });
  },
);

async function abortAHeldPromptWithQueuedWork(this: ScenarioWorld) {
  const { bed } = this;

  bed.pi.configure({ turns: [holdForConfirmation(), { text: 'A fresh answer.' }] });
  const { session } = await createConversation(bed);
  const path = `/api/ui/sessions/${session.id}`;
  await bed.request(`${path}/command`, {
    method: 'POST',
    json: { type: 'prompt', message: 'Wait for input.' },
  });
  await eventually(async () =>
    expect((await bed.json<Snapshot>(`${path}/snapshot`)).view.status).toBe('waiting_for_input'),
  );
  for (const type of ['follow_up', 'steer'] as const) {
    const queued = await bed.request(`${path}/command`, {
      method: 'POST',
      json: { type, message: `Cancelled ${type}.` },
    });
    expect(queued.status).toBe(204);
  }
  const queued = (await snapshot(bed, session.id)).view.queued_turns!;
  expect(queued).toHaveLength(2);

  const response = await bed.request(`${path}/command`, {
    method: 'POST',
    json: { type: 'abort' },
  });

  expect(response.status).toBe(204);
  await eventually(async () =>
    expect((await bed.json<Snapshot>(`${path}/snapshot`)).view.status).toBe('settled'),
  );
  expect(
    (await bed.json<Snapshot>(`${path}/snapshot`)).view.messages.map((message) => message.role),
  ).toEqual(['user']);
  expect(bed.pi.commands().filter((command) => command.type === 'abort')).toHaveLength(1);
  expect((await snapshot(bed, session.id)).view).toMatchObject({
    dialog: null,
    queue: { steering: [], followUp: [] },
    queued_turns: [],
  });
  expect((await snapshot(bed, session.id)).metadata?.unread_turn_ids).toEqual([]);
  for (const turn of queued) {
    const stale = await bed.request(`${path}/queue/${turn.id}`, { method: 'DELETE' });
    expect(stale.status).toBe(409);
  }
  await submitPrompt(bed, session.id, 'Start fresh.');
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.messages).toHaveLength(3),
  );
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.status).toBe('settled'),
  );
  const completed = await snapshot(bed, session.id);
  expect(completed.view.messages).toHaveLength(3);
  expect(promptsFor(bed, session.id).map((command) => command.message)).toEqual(
    ['Wait for input.', 'Start fresh.'].map(webPrompt),
  );

  await bed.restart();
  const restored = await snapshot(bed, session.id);
  return { restored, completed, bed, session };
}
When(
  'I abort a held prompt with queued work',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await abortAHeldPromptWithQueuedWork.call(this);
  },
);

Then(
  'aborting a held turn cancels queued web prompts without replaying them after restart',
  { timeout: 45000 },
  async function (this: ResultOf<typeof abortAHeldPromptWithQueuedWork>) {
    const { restored, completed, bed, session } = this.result;

    expect(restored.view.messages).toEqual(completed.view.messages);
    expect(restored.view.queued_turns).toEqual([]);
    expect(promptsFor(bed, session.id)).toHaveLength(2);
  },
);

async function piExitsWhileHandlingAPrompt(this: ScenarioWorld) {
  const { bed } = this;

  bed.pi.configure({ turns: [{ exitCode: 3 }] });
  const { session } = await createConversation(bed);
  const path = `/api/ui/sessions/${session.id}`;
  const events = await bed.events(session.id);
  await events.waitFor((frame) => frame.type === 'snapshot');

  const response = await bed.request(`${path}/command`, {
    method: 'POST',
    json: { type: 'prompt', message: 'Plan a trip.' },
  });

  expect(response.status).toBe(204);
  const failed = await events.waitFor(
    (frame) =>
      frame.type === 'change' &&
      frame.change.fields?.error?.includes('Pi exited with status 3') === true,
  );
  expect(failed).toMatchObject({
    change: { fields: { error: expect.stringContaining('Pi exited with status 3') } },
  });
  await eventually(async () =>
    expect((await bed.json<Snapshot>(`${path}/snapshot`)).view.status).toBe('stopped'),
  );

  const voice = `${path}/voice/${crypto.randomUUID()}`;
  const blocked = await bed.request(voice, { method: 'PUT', json: { message: 'Try again.' } });
  return { blocked, bed, voice, session, path };
}
When('Pi exits while handling a prompt', { timeout: 45000 }, async function (this: ScenarioWorld) {
  this.result = await piExitsWhileHandlingAPrompt.call(this);
});

Then(
  'a Pi process crash becomes a visible conversation failure',
  { timeout: 45000 },
  async function (this: ResultOf<typeof piExitsWhileHandlingAPrompt>) {
    const { blocked, bed, voice, session, path } = this.result;

    expect(blocked.status).toBe(409);
    expect(await blocked.text()).toContain('uncertain');
    expect((await bed.request(voice)).status).toBe(404);
    expect(promptsFor(bed, session.id)).toHaveLength(1);
    expect((await bed.json<Snapshot>(`${path}/snapshot`)).view.messages).toEqual([]);
  },
);

async function submitInvalidSessionCommands(this: ScenarioWorld) {
  const { bed } = this;

  const { session } = await createConversation(bed);

  const invalid = await bed.request(`/api/ui/sessions/${session.id}/command`, {
    method: 'POST',
    json: { type: 'prompt', message: 42 },
  });
  const missing = await bed.request('/api/ui/sessions/not-found/command', {
    method: 'POST',
    json: { type: 'prompt', message: 'Plan a trip.' },
  });

  expect(invalid.status).toBe(422);
  expect(missing.status).toBe(404);
  expect(bed.pi.records()).toEqual([]);
  const page = await bed.json<SessionPage>('/api/ui/sessions');
  expect(page.sessions).toHaveLength(1);
  expect(page.sessions[0]).toMatchObject({ id: session.id });
  const snapshotPath = `/api/ui/sessions/${session.id}/snapshot`;
  for (const query of [
    'history_limit=0',
    'history_limit=101',
    'history_limit=1.5',
    'history_limit=1e2',
    'history_limit=9007199254740992',
    'before=-1',
    'before=0.5',
    'before=9007199254740992',
    'history_limit=1&before=1',
  ]) {
    expect((await bed.request(`${snapshotPath}?${query}`)).status).toBe(422);
  }
  return { bed, snapshotPath };
}
When('I submit invalid session commands', { timeout: 45000 }, async function (this: ScenarioWorld) {
  this.result = await submitInvalidSessionCommands.call(this);
});

Then(
  'invalid and missing-session commands never start Pi',
  { timeout: 45000 },
  async function (this: ResultOf<typeof submitInvalidSessionCommands>) {
    const { bed, snapshotPath } = this.result;

    expect(await bed.json<Snapshot>(`${snapshotPath}?history_limit=100&before=0`)).toMatchObject({
      history: { start: 0, end: 0, total: 0 },
      view: { messages: [] },
    });
    expect((await bed.request('/api/ui/sessions/not-found/snapshot?history_limit=1')).status).toBe(
      404,
    );
    expect(bed.pi.records()).toEqual([]);
  },
);

async function changeTheQueueWhileAnotherSessionIsActive(this: ScenarioWorld) {
  const { bed } = this;

  // Given one held Pi turn and two durable queued prompts.
  const { session } = await createConversation(bed);
  const other = await createConversation(bed, { name: 'Unrelated session' });
  bed.pi.configure({
    sessions: {
      [session.id]: {
        turns: [
          holdForConfirmation('Initial answer.'),
          holdForConfirmation('Kept answer.'),
          { text: 'Edited answer.' },
        ],
      },
    },
  });
  const path = `/api/ui/sessions/${session.id}`;
  await submitPrompt(bed, session.id, 'Hold the initial turn.');
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.dialog).toMatchObject({ id: 'hold' }),
  );
  const events = await bed.events(session.id);
  await events.waitFor((frame) => frame.type === 'snapshot');
  await submitPrompt(bed, session.id, 'Keep next.');
  await submitPrompt(bed, session.id, 'Replace this draft.');
  const before = await snapshot(bed, session.id);
  const queued = before.view.queued_turns!;
  expect(queued.map((turn) => turn.message).sort()).toEqual(['Keep next.', 'Replace this draft.']);
  const kept = queued.find((turn) => turn.message === 'Keep next.')!;
  const removed = queued.find((turn) => turn.message === 'Replace this draft.')!;

  // When a foreign session tries removal, ownership validation preserves the queue.
  const foreign = await bed.request(`/api/ui/sessions/${other.session.id}/queue/${removed.id}`, {
    method: 'DELETE',
  });
  expect(foreign.status).toBe(404);
  expect(await foreign.json()).toEqual({ error: 'Turn not found' });
  expect((await snapshot(bed, session.id)).view.queued_turns).toEqual(queued);
  expect((await bed.request(`${path}/queue/missing`, { method: 'DELETE' })).status).toBe(404);

  // Then cancel-and-resubmit edits only the selected prompt and gives it a new identity.
  expect((await bed.request(`${path}/queue/${removed.id}`, { method: 'DELETE' })).status).toBe(204);
  const cancelled = await events.waitFor(
    (frame) =>
      frame.type === 'change' &&
      frame.sequence > before.sequence &&
      frame.change.fields?.queued_turns?.length === 1,
  );
  expect(cancelled).toMatchObject({
    change: { fields: { queued_turns: [kept], queue: { followUp: ['Keep next.'] } } },
  });
  const stale = await bed.request(`${path}/queue/${removed.id}`, { method: 'DELETE' });
  expect(stale.status).toBe(409);
  expect(await stale.json()).toEqual({ error: 'Turn is no longer queued' });
  await submitPrompt(bed, session.id, 'Edited draft.');
  const edited = (await snapshot(bed, session.id)).view;
  expect(edited.queued_turns).toEqual([kept, { id: expect.any(String), message: 'Edited draft.' }]);
  expect(edited.queued_turns![1].id).not.toBe(removed.id);
  expect(edited.queue).toEqual({ steering: [], followUp: ['Keep next.', 'Edited draft.'] });

  await confirmTurn(bed, session.id);
  await eventually(async () =>
    expect(
      await (async () => {
        const { view } = await snapshot(bed, session.id);
        return [view.messages.length, view.dialog?.id];
      })(),
    ).toEqual([3, 'hold']),
  );
  expect((await bed.request(`${path}/queue/${kept.id}`, { method: 'DELETE' })).status).toBe(409);
  await confirmTurn(bed, session.id);
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.messages).toHaveLength(6),
  );
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.status).toBe('settled'),
  );
  const completed = await snapshot(bed, session.id);
  expect(completed.view.queued_turns).toEqual([]);
  expect(promptsFor(bed, session.id).map((command) => command.message)).toEqual(
    ['Hold the initial turn.', 'Keep next.', 'Edited draft.'].map(webPrompt),
  );
  expect(promptsFor(bed, other.session.id)).toEqual([]);

  await bed.restart();
  return { bed, session, completed, path, removed };
}
When(
  'I change the queue while another session is active',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await changeTheQueueWhileAnotherSessionIsActive.call(this);
  },
);

Then(
  'queued prompts can be removed and edited without cancelling another session or admitted work',
  { timeout: 45000 },
  async function (this: ResultOf<typeof changeTheQueueWhileAnotherSessionIsActive>) {
    const { bed, session, completed, path, removed } = this.result;

    expect((await snapshot(bed, session.id)).view.messages).toEqual(completed.view.messages);
    expect((await snapshot(bed, session.id)).view.queued_turns).toEqual([]);
    expect((await bed.request(`${path}/queue/${removed.id}`, { method: 'DELETE' })).status).toBe(
      409,
    );
  },
);

async function acknowledgeForeignUnfinishedAndCompletedAnswers(this: ScenarioWorld) {
  const { bed } = this;

  // Given a blank completed answer, a visible answer, and another bot's held work.
  const first = await createConversation(bed);
  const second = await createConversation(bed, { name: 'Second reader' });
  bed.pi.configure({
    sessions: {
      [first.session.id]: { turns: [{ text: ' \t\n ' }, { text: 'Visible answer.' }] },
      [second.session.id]: {
        turns: [holdForConfirmation('Held answer.'), { text: 'Queued answer.' }],
      },
    },
  });
  await submitPrompt(bed, first.session.id);
  await eventually(async () =>
    expect((await snapshot(bed, first.session.id)).view.messages).toHaveLength(2),
  );
  await eventually(async () =>
    expect((await snapshot(bed, first.session.id)).view.status).toBe('settled'),
  );
  expect((await snapshot(bed, first.session.id)).metadata?.unread_turn_ids).toEqual([]);
  expect(await unreadAgents(bed)).toEqual([]);
  await submitPrompt(bed, first.session.id, 'Give a visible answer.');
  await eventually(async () =>
    expect((await snapshot(bed, first.session.id)).metadata?.unread_turn_ids).toHaveLength(1),
  );
  const firstIds = (await snapshot(bed, first.session.id)).metadata!.unread_turn_ids!;
  await submitPrompt(bed, second.session.id, 'Hold this answer.');
  await eventually(async () =>
    expect((await snapshot(bed, second.session.id)).view.dialog).toMatchObject({ id: 'hold' }),
  );
  await submitPrompt(bed, second.session.id, 'Answer after confirmation.');
  const pendingId = (await snapshot(bed, second.session.id)).view.queued_turns![0].id;

  // When acknowledgements name a foreign answer or unfinished work, they do not pre-read it.
  expect(
    (await readAnswers(bed, second.session.id, [...firstIds, pendingId, 'missing']))
      .unread_turn_ids,
  ).toEqual([]);
  expect((await readAnswers(bed, first.session.id, [])).unread_turn_ids).toEqual(firstIds);
  await confirmTurn(bed, second.session.id);
  await eventually(async () =>
    expect((await snapshot(bed, second.session.id)).metadata?.unread_turn_ids).toHaveLength(2),
  );
  await eventually(async () =>
    expect((await snapshot(bed, second.session.id)).view.status).toBe('settled'),
  );
  const secondIds = (await snapshot(bed, second.session.id)).metadata!.unread_turn_ids!;
  expect(secondIds).toContain(pendingId);
  expect(await unreadAgents(bed)).toEqual(
    [first.agent.id, second.agent.id].sort((left, right) => left - right),
  );
  const acknowledgedId = secondIds.find((id) => id !== pendingId)!;
  expect(
    (await readAnswers(bed, second.session.id, [acknowledgedId, acknowledgedId, ...firstIds]))
      .unread_turn_ids,
  ).toEqual([pendingId]);
  expect((await readAnswers(bed, first.session.id, firstIds)).unread_turn_ids).toEqual([]);

  // Then restart retains the exact unread set, and repeated reads publish no new sequence.
  await bed.restart();
  expect((await snapshot(bed, first.session.id)).metadata?.unread_turn_ids).toEqual([]);
  const before = await snapshot(bed, second.session.id);
  expect(before.metadata?.unread_turn_ids).toEqual([pendingId]);
  expect(
    (await readAnswers(bed, second.session.id, [acknowledgedId, 'missing'])).unread_turn_ids,
  ).toEqual([pendingId]);
  expect((await snapshot(bed, second.session.id)).sequence).toBe(before.sequence);
  const events = await bed.events(second.session.id);
  const initial = await events.waitFor((frame) => frame.type === 'snapshot');
  expect(
    (await readAnswers(bed, second.session.id, [pendingId, pendingId])).unread_turn_ids,
  ).toEqual([]);
  const acknowledged = await events.waitFor(
    (frame) =>
      (frame.type === 'snapshot' || frame.type === 'change') &&
      frame.sequence > initial.sequence &&
      frame.metadata?.unread_turn_ids?.length === 0,
  );
  expect(acknowledged).toMatchObject({ metadata: { id: second.session.id, unread_turn_ids: [] } });
  const read = await snapshot(bed, second.session.id);
  expect((await readAnswers(bed, second.session.id, [pendingId])).unread_turn_ids).toEqual([]);
  expect((await snapshot(bed, second.session.id)).sequence).toBe(read.sequence);
  expect(await unreadAgents(bed)).toEqual([]);
  const missing = await bed.request('/api/ui/sessions/missing/read', {
    method: 'POST',
    json: { turn_ids: firstIds },
  });
  return { missing };
}
When(
  'I acknowledge foreign unfinished and completed answers',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await acknowledgeForeignUnfinishedAndCompletedAnswers.call(this);
  },
);

Then(
  'only owned completed visible answers become read and acknowledgements persist idempotently',
  { timeout: 45000 },
  async function (this: ResultOf<typeof acknowledgeForeignUnfinishedAndCompletedAnswers>) {
    const { missing } = this.result;

    expect(missing.status).toBe(404);
  },
);
