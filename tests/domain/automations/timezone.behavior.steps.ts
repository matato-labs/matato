import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import assert from 'node:assert/strict';

import type { Configuration } from '../../../src/shared/apiTypes.ts';
import {
  automationSources,
  createAutomation,
  futureCron,
  heldRun,
  scheduledJobs,
} from '../../support/automations/fixtures.ts';
import type { ResultOf, ScenarioWorld } from '../../support/behavior.ts';
import { holdForConfirmation, promptsFor } from '../../support/bots/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';
import type { TestBed } from '../../support/testBed.ts';

function readSettings(bed: TestBed) {
  return bed.json<{ configuration: Configuration }>('/api/ui/settings');
}

async function editTimezoneAndThinkingLevel(
  bed: TestBed,
  timezone: string,
  before: { configuration: Configuration },
) {
  const level = before.configuration.thinking_level === 'high' ? 'low' : 'high';

  const response = await bed.request('/api/ui/settings', {
    method: 'PATCH',
    json: { timezone, thinking_level: level },
  });

  return { bed, before, response };
}

type EditWorld = ResultOf<typeof editTimezoneAndThinkingLevel>;

async function expectRejectedEdit({ bed, before, response }: EditWorld['result']) {
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({
    errors: { timezone: ['must be a valid IANA timezone'] },
  });
  expect(await readSettings(bed)).toEqual(before);
}

async function scheduleAJobInADifferentTimeZone(this: ScenarioWorld) {
  const { bed } = this;

  // Given a timezone distinct from both the backend process UTC and the workspace default.
  const { agent, session } = await createConversation(bed);
  const timezone = 'Pacific/Kiritimati';
  expect(
    (
      await bed.request('/api/ui/settings', {
        method: 'PATCH',
        json: { timezone },
      })
    ).status,
  ).toBe(204);
  const settings = await readSettings(bed);
  expect(settings.configuration.timezone).toBe(timezone);
  bed.pi.configure({
    turns: [holdForConfirmation()],
    sessions: { [session.id]: { turns: [{ text: 'Timezone result delivery.' }] } },
  });
  const { at, schedule } = futureCron(timezone);
  const automation = await createAutomation(bed, agent.id, { schedule });

  // When a mixed settings edit supplies an invalid timezone, no setting or job may change.
  const edit = await editTimezoneAndThinkingLevel(bed, 'Invalid/Timezone', settings);
  await expectRejectedEdit(edit);
  expect(await bed.json(`/api/automations/${automation.id}`)).toEqual({ automation });
  await bed.restart();

  // Then startup loads the persisted timezone before the future event, which creates a real run.
  assert.ok(Date.now() < at, 'Backend must restart before the scheduled event');
  expect(await readSettings(bed)).toEqual(settings);
  expect(await scheduledJobs(bed)).toBe(1);
  const run = await heldRun(bed, agent.id, expect, 25_000);
  return { at, run, agent, bed, session, automation };
}

When(
  'I schedule a job in a different time zone',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await scheduleAJobInADifferentTimeZone.call(this);
  },
);

Then(
  'a persisted IANA timezone drives a real future cron event and invalid timezone edits are atomic',
  { timeout: 45000 },
  async function (this: ResultOf<typeof scheduleAJobInADifferentTimeZone>) {
    const { at, run, agent, bed, session, automation } = this.result;

    expect(Date.now()).toBeGreaterThanOrEqual(at);
    expect(run).toMatchObject({ agent_id: agent.id });
    expect(automationSources(bed, agent.id)).toContainEqual({ id: run.id, source: 'automation' });
    expect(run.id).not.toBe(session.id);
    expect(promptsFor(bed, run.id)).toMatchObject([
      { message: expect.stringContaining(automation.user_prompt) },
    ]);
    expect(promptsFor(bed, session.id)).toEqual([]);
  },
);

When(
  'I change the thinking level and set the workspace timezone to {string}',
  async function (this: ScenarioWorld, offset: string) {
    const before = await readSettings(this.bed);

    this.result = await editTimezoneAndThinkingLevel(this.bed, offset, before);
  },
);

Then(
  'the timezone is rejected and all workspace settings are unchanged',
  async function (this: EditWorld) {
    await expectRejectedEdit(this.result);
  },
);
