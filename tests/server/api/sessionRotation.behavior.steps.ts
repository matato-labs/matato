import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ResultOf, ScenarioWorld } from '../../support/channels/fixtures.ts';
import { eventually } from '../../support/eventually.ts';
import {
  confirmTurn,
  holdForConfirmation,
  promptsFor,
  snapshot,
  submitPrompt,
} from '../../support/bots/fixtures.ts';
import { retainedData } from '../../support/bots/retainedData.ts';
import {
  connectIntegration,
  conversationFor,
  outgoingMessages,
  receiveMessage,
} from '../../support/channels/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';
import { unreadAgents, webPrompt } from '../../support/sessions/fixtures.ts';

async function rotateContextDuringAQueuedTurn(this: ScenarioWorld) {
  const { bed } = this;

  // Given a held answer that exceeds the model's rotation limit and two queued prompts.
  const model = { provider: 'mock', id: 'small', contextWindow: 2000 };
  const answer = 'Saved travel advice. '.repeat(90);
  bed.pi.configure({ models: [model], turns: [holdForConfirmation(answer)] });
  const { agent, session } = await createConversation(bed);
  await submitPrompt(bed, session.id, 'Save the old advice.');
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.dialog).toMatchObject({ id: 'hold' }),
  );
  const oldFile = retainedData(bed, agent.id).sessions[0]!.session_file!;
  const oldPrefix = readFileSync(oldFile, 'utf8');
  await submitPrompt(bed, session.id, 'First queued question.');
  await submitPrompt(bed, session.id, 'Second queued question.');
  const queued = (await snapshot(bed, session.id)).view.queued_turns!;
  expect(queued.map((turn) => turn.message)).toEqual([
    'First queued question.',
    'Second queued question.',
  ]);

  // When completion triggers rotation, only the new worker reads the replacement scenario.
  bed.pi.configure({
    models: [model],
    turns: [{ text: 'First queued answer.' }, { text: 'Second queued answer.' }],
  });
  await confirmTurn(bed, session.id);
  await eventually(async () =>
    expect(retainedData(bed, agent.id).turns.map((turn) => turn.status)).toEqual([
      'completed',
      'completed',
      'completed',
    ]),
  );
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.status).toBe('settled'),
  );

  // Then bot identity and queued turn identities survive, while the old history is archived.
  const current = await snapshot(bed, session.id);
  expect(current.metadata).toMatchObject({ id: session.id, agent_id: agent.id });
  const newFile = retainedData(bed, agent.id).sessions.find(
    (row) => row.id === session.id,
  )!.session_file!;
  expect(newFile).not.toBe(oldFile);
  const oldHeader = JSON.parse(oldPrefix.split('\n')[0]!) as { id: string };
  const newHeader = JSON.parse(readFileSync(newFile, 'utf8').split('\n')[0]!) as { id: string };
  expect(newHeader.id).not.toBe(oldHeader.id);
  expect(current.view.messages).toEqual([
    { role: 'user', content: webPrompt('First queued question.') },
    expect.objectContaining({ content: [{ type: 'text', text: 'First queued answer.' }] }),
    { role: 'user', content: webPrompt('Second queued question.') },
    expect.objectContaining({ content: [{ type: 'text', text: 'Second queued answer.' }] }),
  ]);
  expect(current.view.queued_turns).toEqual([]);
  const retained = retainedData(bed, agent.id);
  expect(retained.turns.map((turn) => turn.id)).toEqual([
    expect.any(String),
    ...queued.map((turn) => turn.id),
  ]);
  expect(retained.turns.every((turn) => turn.session_id === session.id)).toBe(true);
  const history = await bed.json<{ sessions: Array<typeof session> }>(
    `/api/ui/sessions?agent_id=${agent.id}&archived=true`,
  );
  expect(history.sessions).toHaveLength(1);
  const archived = await snapshot(bed, history.sessions[0]!.id);
  expect(retained.sessions.find((row) => row.id === history.sessions[0]!.id)?.session_file).toBe(
    oldFile,
  );
  expect(archived.view.messages).toHaveLength(2);
  expect(archived.view.messages[1]).toMatchObject({ content: [{ type: 'text', text: answer }] });
  const oldTranscript = readFileSync(oldFile, 'utf8');
  expect(oldTranscript.startsWith(oldPrefix)).toBe(true);
  expect(oldTranscript).not.toContain('queued question');
  expect(promptsFor(bed, session.id).map((command) => command.message)).toEqual(
    ['Save the old advice.', ...queued.map((turn) => turn.message)].map(webPrompt),
  );

  await bed.restart();
  expect(
    (await bed.request(`/api/ui/sessions/${session.id}/open`, { method: 'POST' })).status,
  ).toBe(204);
  const restored = await snapshot(bed, session.id);
  return { restored, current, bed, agent, retained, oldFile, oldTranscript, session };
}
When(
  'I rotate context during a queued turn',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await rotateContextDuringAQueuedTurn.call(this);
  },
);

Then(
  'context rotation preserves the old transcript and executes queued turns once across restart',
  { timeout: 45000 },
  async function (this: ResultOf<typeof rotateContextDuringAQueuedTurn>) {
    const { restored, current, bed, agent, retained, oldFile, oldTranscript, session } =
      this.result;

    expect(restored.view.messages).toEqual(current.view.messages);
    expect(restored.view.token_usage).toEqual(current.view.token_usage);
    expect(retainedData(bed, agent.id)).toEqual(retained);
    expect(readFileSync(oldFile, 'utf8')).toBe(oldTranscript);
    expect(promptsFor(bed, session.id)).toHaveLength(3);
  },
);

async function resetAnUnreadableTranscript(this: ScenarioWorld) {
  const { bed } = this;

  // Given a saved transcript that prevents the bot from opening.
  const { agent, session } = await createConversation(bed);
  expect(
    (await bed.request(`/api/ui/sessions/${session.id}/open`, { method: 'POST' })).status,
  ).toBe(204);
  const original = retainedData(bed, agent.id).sessions[0]!;
  const oldFile = original.session_file!;
  expect(original.pi_session_id).toEqual(expect.any(String));
  expect(
    (await bed.request(`/api/ui/sessions/${session.id}/stop`, { method: 'POST' })).status,
  ).toBe(204);
  const corrupt = 'Invalid transcript header\n';
  writeFileSync(oldFile, corrupt);
  expect((await bed.request(`/api/ui/sessions/${session.id}/open`, { method: 'POST' })).ok).toBe(
    false,
  );

  // When an operator resets the session and sends a new prompt.
  bed.pi.configure({ turns: [{ text: 'Fresh answer.' }] });
  const response = await bed.request(`/api/ui/agents/${agent.id}/reset-session`, {
    method: 'POST',
  });
  expect(response.status).toBe(204);
  expect((await snapshot(bed, session.id)).view.messages).toEqual([]);
  expect(retainedData(bed, agent.id).sessions).toContainEqual({
    id: session.id,
    session_file: null,
    pi_session_id: null,
  });
  await submitPrompt(bed, session.id, 'Start again.');

  // Then the same bot and session answer using the fresh transcript.
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.messages).toEqual([
      { role: 'user', content: webPrompt('Start again.') },
      expect.objectContaining({ content: [{ type: 'text', text: 'Fresh answer.' }] }),
    ]),
  );
  const retained = retainedData(bed, agent.id).sessions;
  const freshFile = retained.find((row) => row.id === session.id)?.session_file;
  expect(freshFile).toEqual(expect.any(String));
  expect(freshFile).not.toBe(oldFile);
  const history = await bed.json<{ sessions: Array<typeof session> }>(
    `/api/ui/sessions?agent_id=${agent.id}&archived=true`,
  );
  return { history, retained, original, oldFile, corrupt };
}
When('I reset an unreadable transcript', { timeout: 45000 }, async function (this: ScenarioWorld) {
  this.result = await resetAnUnreadableTranscript.call(this);
});

Then(
  'reset replaces an unreadable standing transcript without losing it',
  { timeout: 45000 },
  async function (this: ResultOf<typeof resetAnUnreadableTranscript>) {
    const { history, retained, original, oldFile, corrupt } = this.result;

    expect(history.sessions).toHaveLength(1);
    expect(retained).toContainEqual({ ...original, id: history.sessions[0]!.id });
    expect(readFileSync(oldFile, 'utf8')).toBe(corrupt);
  },
);

async function resetAChannelWithQueuedWork(this: ScenarioWorld) {
  const bed = this.channelBed;
  // Given a channel turn that emits its answer during shutdown and a queued web prompt.
  bed.pi.configure({
    turns: [{ ...holdForConfirmation('Old answer.'), finishOnClose: true }],
  });
  const connection = await connectIntegration(bed);
  const agentId = connection.agent_id;
  const session = await conversationFor(bed, connection);
  receiveMessage(bed, { text: 'Old prompt.' });
  await eventually(
    async () => expect((await snapshot(bed, session.id)).view.dialog).toMatchObject({ id: 'hold' }),
    { timeout: 7000 },
  );
  await submitPrompt(bed, session.id, 'Do not replay.');

  const before = retainedData(bed, agentId);
  expect(before.bindings).toHaveLength(1);
  expect(before.turns.map((turn) => turn.source_kind)).toEqual(['channel', 'web']);

  const response = await bed.request(`/api/ui/agents/${agentId}/reset-session`, {
    method: 'POST',
  });

  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
  expect(bed.pi.runningPids()).toEqual([]);
  expect(retainedData(bed, agentId).turns).toMatchObject(
    before.turns.map(({ id, session_id, source_kind }) => ({
      id,
      session_id,
      source_kind,
      status: 'cancelled',
    })),
  );
  expect((await snapshot(bed, session.id)).view).toMatchObject({
    messages: [],
    queued_turns: [],
  });

  bed.pi.configure({ turns: [{ text: 'Fresh answer.' }] });
  receiveMessage(bed, { id: 2, text: 'Fresh prompt.' });
  await eventually(
    async () =>
      expect(outgoingMessages(bed).map((request) => request.body.text)).toEqual(['Fresh answer.']),
    {
      timeout: 7000,
    },
  );
  expect((await snapshot(bed, session.id)).view.messages).toEqual([
    { role: 'user', content: expect.stringMatching(/\n\nFresh prompt\.$/) },
    expect.objectContaining({ content: [{ type: 'text', text: 'Fresh answer.' }] }),
  ]);
  const after = retainedData(bed, agentId);
  return { after, before };
}
When(
  'I reset a channel with queued work',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await resetAChannelWithQueuedWork.call(this);
  },
);

Then(
  'reset cancels shared turns and preserves the channel binding',
  { timeout: 45000 },
  async function (this: ResultOf<typeof resetAChannelWithQueuedWork>) {
    const { after, before } = this.result;
    expect(after.agent).toEqual(before.agent);
    expect(after.connections).toEqual(before.connections);
    expect(after.bindings).toEqual(before.bindings);
  },
);

async function piDiscoveryFailsDuringAQueuedReset(this: ScenarioWorld) {
  const { bed } = this;

  const model = { provider: 'mock', id: 'small', contextWindow: 2000 };
  bed.pi.configure({ models: [model], turns: [holdForConfirmation('Saved advice. '.repeat(150))] });
  const { agent, session } = await createConversation(bed);
  await submitPrompt(bed, session.id, 'Save the advice.');
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.dialog).toMatchObject({ id: 'hold' }),
  );
  await submitPrompt(bed, session.id, 'Do not replay.');

  const discoveryGate = join(bed.root, 'rotation-discovery');
  const discoveries = () =>
    bed.pi.commands().filter((command) => command.type === 'get_state').length;
  const previousDiscoveries = discoveries();
  bed.pi.configure({
    models: [model],
    discoveryGate,
    responses: { get_state: { success: false, error: 'Pi discovery failed' } },
  });
  await confirmTurn(bed, session.id);
  await eventually(async () => expect(await discoveries()).toBe(previousDiscoveries + 1));

  const before = retainedData(bed, agent.id);
  const reset = () => bed.request(`/api/ui/agents/${agent.id}/reset-session`, { method: 'POST' });
  const resets = [reset(), reset()];
  let responses: Array<Response>;
  try {
    expect((await Promise.race(resets)).status).toBe(409);
    const prompt = await bed.request(`/api/ui/sessions/${session.id}/command`, {
      method: 'POST',
      json: { type: 'prompt', message: 'Do not start during reset.' },
    });
    expect(prompt.status).toBe(409);
    expect(retainedData(bed, agent.id)).toEqual(before);
  } finally {
    writeFileSync(discoveryGate, '');
    responses = await Promise.all(resets);
  }
  return { responses, bed, agent, session };
}
When(
  'Pi discovery fails during a queued reset',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await piDiscoveryFailsDuringAQueuedReset.call(this);
  },
);

Then(
  'reset cancels a queued prompt when replacement Pi discovery fails',
  { timeout: 45000 },
  async function (this: ResultOf<typeof piDiscoveryFailsDuringAQueuedReset>) {
    const { responses, bed, agent, session } = this.result;

    expect(responses.map((response) => response.status).sort()).toEqual([204, 409]);

    expect(retainedData(bed, agent.id).turns.map((turn) => turn.status)).toEqual([
      'completed',
      'cancelled',
    ]);
    expect((await snapshot(bed, session.id)).view).toMatchObject({
      messages: [],
      queued_turns: [],
    });
  },
);

async function retryResettingAConversationWithUnreadAnswers(this: ScenarioWorld) {
  const { bed } = this;

  bed.pi.configure({
    turns: [
      {
        text: 'Old answer.',
        events: [
          {
            type: 'extension_ui_request',
            method: 'set_editor_text',
            id: 'draft',
            text: 'Old draft.',
          },
        ],
      },
    ],
  });
  const { agent, session } = await createConversation(bed);
  await submitPrompt(bed, session.id, 'Old question.');
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).metadata?.unread_turn_ids).toEqual([
      expect.any(String),
    ]),
  );
  expect(await unreadAgents(bed)).toEqual([agent.id]);
  const old = (await snapshot(bed, session.id)).view;
  expect(old.editor_text?.text).toBe('Old draft.');
  const events = await bed.events(session.id);
  await events.waitFor((frame) => frame.type === 'snapshot' && frame.view.messages.length === 2);

  const reset = () => bed.request(`/api/ui/agents/${agent.id}/reset-session`, { method: 'POST' });
  expect((await reset()).status).toBe(204);
  const refreshed = await events.waitFor(
    (frame) => frame.type === 'snapshot' && frame.view.messages.length === 0,
  );
  expect(refreshed).toMatchObject({
    view: { messages: [], editor_text: null },
    metadata: { id: session.id, unread_turn_ids: [] },
  });
  expect(await unreadAgents(bed)).toEqual([]);
  const afterReset = retainedData(bed, agent.id);
  expect((await reset()).status).toBe(204);
  expect(retainedData(bed, agent.id)).toEqual(afterReset);

  const history = await bed.json<{ sessions: Array<typeof session> }>(
    `/api/ui/sessions?agent_id=${agent.id}&archived=true`,
  );
  return { history, bed, old };
}
When(
  'I retry resetting a conversation with unread answers',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await retryResettingAConversationWithUnreadAnswers.call(this);
  },
);

Then(
  'reset clears unread answers and a retry does not archive an empty conversation',
  { timeout: 45000 },
  async function (this: ResultOf<typeof retryResettingAConversationWithUnreadAnswers>) {
    const { history, bed, old } = this.result;

    expect(
      await Promise.all(
        history.sessions.map(async ({ id }) => (await snapshot(bed, id)).view.messages),
      ),
    ).toEqual([old.messages]);
  },
);
