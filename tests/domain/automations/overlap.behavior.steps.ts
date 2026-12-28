import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import {
  automationRuns,
  createAutomation,
  heldRun,
  scheduledJobs,
  schedulerTimeout,
} from '../../support/automations/fixtures.ts';
import type { ResultOf, ScenarioWorld } from '../../support/behavior.ts';
import { eventually } from '../../support/eventually.ts';
import { holdForConfirmation, promptsFor, snapshot } from '../../support/bots/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';

async function aSecondCronEventArrivesDuringAHeldRun(this: ScenarioWorld) {
  const { bed } = this;

  // Given two per-second jobs; the witness can overlap while the target holds its first turn.
  const target = await createConversation(bed);
  const witness = await createConversation(bed, { name: 'Scheduler witness' });
  bed.pi.configure({
    turns: [holdForConfirmation()],
    sessions: {
      [target.session.id]: { turns: [{ text: 'Target result delivery.' }] },
      [witness.session.id]: { turns: [{ text: 'Witness result delivery.' }] },
    },
  });
  const automation = await createAutomation(bed, target.agent.id);
  const clock = await createAutomation(bed, witness.agent.id, {
    job_name: 'Overlapping scheduler witness',
    can_overlap: true,
  });
  const first = await heldRun(bed, target.agent.id, expect);
  const before = (await automationRuns(bed, witness.agent.id)).length;

  // When at least three further real cron events occur, the target must still have only one run.
  await eventually(
    async () =>
      expect((await automationRuns(bed, witness.agent.id)).length).toBeGreaterThanOrEqual(
        before + 3,
      ),
    {
      timeout: schedulerTimeout,
    },
  );
  expect((await automationRuns(bed, target.agent.id)).map((run) => run.id)).toEqual([first.id]);
  expect((await snapshot(bed, first.id)).view.dialog).toMatchObject({ id: 'hold' });
  expect(promptsFor(bed, first.id)).toHaveLength(1);
  expect(promptsFor(bed, target.session.id)).toEqual([]);

  // When an HTTP edit enables overlap, the five-second refresh installs it without releasing the hold.
  const updated = await bed.request(`/api/automations/${automation.id}`, {
    method: 'PATCH',
    json: { can_overlap: true },
  });
  expect(updated.status).toBe(200);
  await eventually(
    async () =>
      expect((await automationRuns(bed, target.agent.id)).length).toBeGreaterThanOrEqual(3),
    {
      timeout: schedulerTimeout,
    },
  );
  for (const job of [automation, clock]) {
    expect(
      (
        await bed.request(`/api/automations/${job.id}`, {
          method: 'PATCH',
          json: { enabled: false },
        })
      ).status,
    ).toBe(200);
  }
  await eventually(async () => expect(await scheduledJobs(bed)).toBe(0), {
    timeout: schedulerTimeout,
  });

  // Then each overlapping run owns a distinct public session and a separately held Pi turn.
  const runs = await automationRuns(bed, target.agent.id);
  expect(runs.length).toBeGreaterThanOrEqual(3);
  expect(new Set(runs.map((run) => run.id)).size).toBe(runs.length);
  for (const run of runs) {
    expect(run.id).not.toBe(target.session.id);
    await eventually(
      async () => expect((await snapshot(bed, run.id)).view.dialog).toMatchObject({ id: 'hold' }),
      { timeout: schedulerTimeout },
    );
    expect(promptsFor(bed, run.id)).toHaveLength(1);
  }
  return { bed, target };
}
When(
  'a second cron event arrives during a held run',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aSecondCronEventArrivesDuringAHeldRun.call(this);
  },
);

Then(
  'cron skips an active non-overlapping job and starts independent runs after overlap is enabled',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aSecondCronEventArrivesDuringAHeldRun>) {
    const { bed, target } = this.result;

    expect(promptsFor(bed, target.session.id)).toEqual([]);
    expect((await snapshot(bed, target.session.id)).view.messages).toEqual([]);
  },
);
