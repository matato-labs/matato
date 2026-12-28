import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import type { ResultOf, ScenarioWorld } from '../support/behavior.ts';
import { eventually } from '../support/eventually.ts';
import { promptsFor, snapshot, submitPrompt } from '../support/bots/fixtures.ts';
import { createConversation } from '../support/conversation.ts';
import { transportEvidence } from '../support/pi/evidence.ts';
import { containsReply } from '../support/webSocket.ts';

async function piWritesFragmentedRecordsWithUnicode(this: ScenarioWorld) {
  const { bed } = this;

  const reply = 'Visit 🌍 Berlin.\r\nNext\u2028line\u2029paragraph.';
  const { session } = await createConversation(bed);
  bed.pi.configure({
    sessions: { [session.id]: { turns: [{ text: reply, wire: 'fragmented' }] } },
  });
  const events = await bed.events(session.id);
  await events.waitFor((frame) => frame.type === 'snapshot');

  await submitPrompt(bed, session.id, 'Preserve this answer exactly.');

  const answer = await events.waitFor(
    (frame) => frame.type === 'change' && containsReply(frame, '🌍'),
  );
  return { answer, reply, bed, session };
}
When(
  'Pi writes fragmented records with Unicode',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await piWritesFragmentedRecordsWithUnicode.call(this);
  },
);

Then(
  'fragmented UTF-8 and CRLF records preserve the Unicode reply',
  { timeout: 45000 },
  async function (this: ResultOf<typeof piWritesFragmentedRecordsWithUnicode>) {
    const { answer, reply, bed, session } = this.result;

    expect(answer).toMatchObject({
      change: {
        messages: expect.arrayContaining([
          expect.objectContaining({ role: 'assistant', content: [{ type: 'text', text: reply }] }),
        ]),
      },
    });
    await eventually(async () =>
      expect(transportEvidence(bed, session.id).turns[0]?.status).toBe('completed'),
    );
    expect((await snapshot(bed, session.id)).view.messages[1].content).toEqual([
      { type: 'text', text: reply },
    ]);
    expect(transportEvidence(bed, session.id).messages[1].content).toEqual([
      { type: 'text', text: reply },
    ]);
  },
);

async function piWritesMalformedJSONBeforeANewPrompt(this: ScenarioWorld) {
  const { bed } = this;

  const reason = 'Pi emitted malformed JSON';
  const { session } = await createConversation(bed);
  bed.pi.configure({
    sessions: { [session.id]: { turns: [{ wire: 'malformedJson' }] } },
  });
  const events = await bed.events(session.id);
  await events.waitFor((frame) => frame.type === 'snapshot');

  await submitPrompt(bed, session.id, 'Do not invent an answer after a protocol failure.');

  await events.waitFor((frame) => frame.type === 'change' && frame.change.fields?.error === reason);
  await eventually(async () =>
    expect(transportEvidence(bed, session.id).turns[0]?.status).toBe('uncertain'),
  );
  const saved = transportEvidence(bed, session.id);
  expect(saved.turns).toEqual([
    expect.objectContaining({ status: 'uncertain', error: reason, result: null }),
  ]);
  expect(saved.messages.map((message) => message.role)).toEqual(['user']);
  expect((await snapshot(bed, session.id)).view.messages.map((message) => message.role)).toEqual([
    'user',
  ]);
  expect(events.frames.some((frame) => containsReply(frame, ''))).toBe(false);
  expect(promptsFor(bed, session.id)).toHaveLength(1);

  await bed.restart();

  expect((await snapshot(bed, session.id)).view.messages.map((message) => message.role)).toEqual([
    'user',
  ]);
  expect(transportEvidence(bed, session.id).turns).toEqual(saved.turns);
  expect(promptsFor(bed, session.id)).toHaveLength(1);

  bed.pi.configure({
    sessions: { [session.id]: { turns: [{ text: 'Follow-up done.' }, { text: 'Ready again.' }] } },
  });
  const queued = await bed.request(`/api/ui/sessions/${session.id}/command`, {
    method: 'POST',
    json: { type: 'follow_up', message: 'Keep my pending task.' },
  });
  expect(queued.status).toBe(204);
  expect(transportEvidence(bed, session.id).turns.map((turn) => turn.status)).toEqual([
    'uncertain',
    'queued',
  ]);
  const invalid = await bed.request(`/api/ui/sessions/${session.id}/command`, {
    method: 'POST',
    json: { type: 'prompt', message: '   ' },
  });
  expect(invalid.status).toBe(422);
  expect(transportEvidence(bed, session.id).turns.map((turn) => turn.status)).toEqual([
    'uncertain',
    'queued',
  ]);

  await submitPrompt(bed, session.id, 'Start a new task.');
  return { bed, session };
}
When(
  'Pi writes malformed JSON before a new prompt',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await piWritesMalformedJSONBeforeANewPrompt.call(this);
  },
);

Then(
  'after malformed JSON, a fresh user prompt resumes queued work without replaying the interrupted turn',
  { timeout: 45000 },
  async function (this: ResultOf<typeof piWritesMalformedJSONBeforeANewPrompt>) {
    const { bed, session } = this.result;

    await eventually(async () =>
      expect(transportEvidence(bed, session.id).turns.map((turn) => turn.status)).toEqual([
        'cancelled',
        'completed',
        'completed',
      ]),
    );
    expect(promptsFor(bed, session.id).map((prompt) => prompt.message)).toEqual([
      expect.stringContaining('Do not invent an answer'),
      expect.stringContaining('Keep my pending task.'),
      expect.stringContaining('Start a new task.'),
    ]);
  },
);

async function piDropsAnAcknowledgement(this: ScenarioWorld) {
  const { bed } = this;

  const { session } = await createConversation(bed);
  bed.pi.configure({
    sessions: { [session.id]: { turns: [{ dropAcknowledgement: true, hold: true }] } },
  });
  const started = performance.now();

  await submitPrompt(bed, session.id, 'The acknowledgement will be lost.');
  return { bed, session, started };
}
When('Pi drops an acknowledgement', { timeout: 45000 }, async function (this: ScenarioWorld) {
  this.result = await piDropsAnAcknowledgement.call(this);
});

Then(
  'a lost acknowledgement reaches the real 15-second RPC timeout without automatic retry',
  { timeout: 45000 },
  async function (this: ResultOf<typeof piDropsAnAcknowledgement>) {
    const { bed, session, started } = this.result;

    await eventually(
      async () => expect(transportEvidence(bed, session.id).turns[0]?.status).toBe('uncertain'),
      { timeout: 20_000 },
    );
    expect(performance.now() - started).toBeGreaterThanOrEqual(15_000);
    expect(transportEvidence(bed, session.id).turns).toEqual([
      expect.objectContaining({
        status: 'uncertain',
        error: 'Pi command timed out; delivery is uncertain and was not retried',
        result: null,
        response: null,
      }),
    ]);
    expect((await bed.request(`/api/ui/models?session_id=${session.id}`)).status).toBe(200);
    expect(promptsFor(bed, session.id)).toHaveLength(1);
  },
);
