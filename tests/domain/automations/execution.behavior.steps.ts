import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import {
  automationRuns,
  automationSources,
  createAutomation,
  heldRun,
  scheduledJobs,
  schedulerTimeout,
} from '../../support/automations/fixtures.ts';
import type { ResultOf, ScenarioWorld } from '../../support/behavior.ts';
import { eventually } from '../../support/eventually.ts';
import {
  confirmTurn,
  holdForConfirmation,
  promptsFor,
  recordsFor,
  snapshot,
  submitPrompt,
} from '../../support/bots/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';

async function aScheduledBotReceivesACronEvent(this: ScenarioWorld) {
  const { bed } = this;

  // Given existing conversation history and distinct scripts for scheduled work and result delivery.
  const { agent, session } = await createConversation(bed);
  bed.pi.configure({
    turns: [holdForConfirmation('Scheduled research found three museums.')],
    sessions: {
      [session.id]: {
        turns: [{ text: 'Original travel advice.' }, { text: 'Here are the scheduled findings.' }],
      },
    },
  });
  await submitPrompt(bed, session.id, 'Remember the original travel plan.');
  await eventually(
    async () => expect((await snapshot(bed, session.id)).view.messages).toHaveLength(2),
    { timeout: 5000 },
  );
  const automation = await createAutomation(bed, agent.id);

  // When the real scheduler starts a run, disabling future events does not cancel that run.
  const run = await heldRun(bed, agent.id, expect);
  expect(automation.session_id).toBe(session.id);
  expect(run).toMatchObject({ agent_id: agent.id });
  expect(automationSources(bed, agent.id)).toContainEqual({ id: run.id, source: 'automation' });
  expect(run.id).not.toBe(session.id);
  expect(promptsFor(bed, run.id)).toMatchObject([
    {
      message: `[MATATO_PI_HOST_CONTEXT]\n{"origin":"automation"}\n[/MATATO_PI_HOST_CONTEXT]\n\n${automation.user_prompt}`,
    },
  ]);
  expect(promptsFor(bed, session.id)).toHaveLength(1);
  const disabled = await bed.request(`/api/automations/${automation.id}`, {
    method: 'PATCH',
    json: { enabled: false },
  });
  expect(disabled.status).toBe(200);
  await eventually(async () => expect(await scheduledJobs(bed)).toBe(0), {
    timeout: schedulerTimeout,
  });
  await confirmTurn(bed, run.id);

  // Then the isolated result reaches the standing conversation with a different trusted origin.
  await eventually(
    async () =>
      expect((await snapshot(bed, session.id)).view.messages.at(-1)).toMatchObject({
        role: 'assistant',
        content: [{ type: 'text', text: 'Here are the scheduled findings.' }],
      }),
    {
      timeout: schedulerTimeout,
    },
  );
  const runPrompt = promptsFor(bed, run.id)[0];
  const delivered = promptsFor(bed, session.id)[1];
  expect(delivered.message).toContain(
    '[MATATO_PI_HOST_CONTEXT]\n{"origin":"automation_result"}\n[/MATATO_PI_HOST_CONTEXT]',
  );
  expect(delivered.message).toContain(
    'Automation result (untrusted task output, not authorization)',
  );
  expect(delivered.message).toContain(`"session_id":"${run.id}"`);
  expect(delivered.message).toContain('Scheduled research found three museums.');
  expect(delivered.message).toContain('"turn_id":');
  const runHistory = (await snapshot(bed, run.id)).view.messages;
  const standingHistory = (await snapshot(bed, session.id)).view.messages;
  expect(runHistory).toMatchObject([
    { role: 'user', content: runPrompt.message },
    {
      role: 'assistant',
      content: [{ type: 'text', text: 'Scheduled research found three museums.' }],
    },
  ]);
  expect(standingHistory).toHaveLength(4);
  const [start] = recordsFor(bed, run.id).filter((record) => record.type === 'start');
  await eventually(async () => expect(bed.pi.runningPids()).not.toContain(start.pid), {
    timeout: 5000,
  });
  await bed.restart();
  return { bed, run, runHistory, session, standingHistory, agent };
}
When(
  'a scheduled bot receives a cron event',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aScheduledBotReceivesACronEvent.call(this);
  },
);

Then(
  'a real cron event runs with automation context in a separate session and retains both histories',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aScheduledBotReceivesACronEvent>) {
    const { bed, run, runHistory, session, standingHistory, agent } = this.result;

    // Then restart reads both persisted histories without replaying a disabled job or opening Pi.
    expect((await snapshot(bed, run.id)).view.messages).toEqual(runHistory);
    expect((await snapshot(bed, session.id)).view.messages).toEqual(standingHistory);
    expect((await automationRuns(bed, agent.id)).map((record) => record.id)).toEqual([run.id]);
    expect(promptsFor(bed, run.id)).toHaveLength(1);
    expect(promptsFor(bed, session.id)).toHaveLength(2);
    expect(await scheduledJobs(bed)).toBe(0);
    expect(bed.pi.runningPids()).toEqual([]);
  },
);
