import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

import { After, Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import {
  createDomainFixture,
  type SessionDomainFixture,
} from '../../support/sessions/domainFixture.ts';

interface Archive {
  domain: SessionDomainFixture;
  agentId: number;
  sessionId: string;
  activeId: string;
  queuedId: string;
  file: string;
  prefix: string;
  transcript: string;
}

After<Archive>('@sessionArchive', async function () {
  await this.domain?.close();
});

Given<Archive>(
  'a travel planner is waiting for confirmation with a follow-up queued',
  async function () {
    this.domain = createDomainFixture();
    const { agents, sessions, mock } = this.domain;
    mock.configure({
      turns: [
        {
          hold: true,
          text: 'The admitted answer is complete.',
          events: [
            { type: 'extension_ui_request', id: 'hold', method: 'confirm', title: 'Continue?' },
          ],
        },
      ],
    });
    this.agentId = agents.create({ name: 'Travel planner' }).id;
    this.sessionId = (await sessions.createForAgent(this.agentId)).id;
    this.activeId = sessions.submitTurn(this.sessionId, 'archive:active', 'web', {
      message: 'Hold.',
    }).id;
    const dialogId = () => sessions.snapshot(this.sessionId).view.dialog?.id;
    const deadline = Date.now() + 4000;
    while (dialogId() !== 'hold' && Date.now() < deadline) await delay(20);
    expect(dialogId()).toBe('hold');
    this.queuedId = sessions.submitTurn(this.sessionId, 'archive:queued', 'automation', {
      message: 'Never dispatch this queued work.',
    }).id;
    this.file = sessions.get(this.sessionId)!.session_file!;
    this.prefix = readFileSync(this.file, 'utf8');
  },
);

When<Archive>('the travel planner is archived', function () {
  const archived = this.domain.agents.archive(this.agentId);
  expect(archived.archived_at).not.toBeNull();
});

Then<Archive>('the active dialog, queued follow-up and transcript are unchanged', function () {
  const { sessions } = this.domain;
  expect(sessions.getTurn(this.activeId)?.status).toBe('waiting');
  expect(sessions.getTurn(this.queuedId)?.status).toBe('queued');
  expect(readFileSync(this.file, 'utf8')).toBe(this.prefix);
});

Then<Archive>(
  'the archived planner rejects new prompts, steering and model changes',
  async function () {
    const { sessions } = this.domain;
    expect(() =>
      sessions.submitTurn(this.sessionId, 'archive:new', 'web', { message: 'Reject this.' }),
    ).toThrow('archived');
    await expect(
      sessions.command(this.sessionId, { type: 'steer', message: 'Reject this steer.' }),
    ).rejects.toThrow('archived');
    await expect(
      sessions.command(this.sessionId, { type: 'set_model', provider: 'mock', modelId: 'other' }),
    ).rejects.toThrow('archived');
  },
);

When<Archive>("the user confirms the archived planner's existing dialog", async function () {
  await this.domain.sessions.respond(this.sessionId, {
    type: 'extension_ui_response',
    id: 'hold',
    confirmed: true,
  });
});

Then<Archive>(
  'the admitted answer completes but the queued follow-up fails before dispatch',
  async function () {
    const { sessions, mock } = this.domain;
    expect((await sessions.waitTurn(this.activeId)).status).toBe('completed');
    expect(await sessions.waitTurn(this.queuedId)).toMatchObject({
      status: 'failed',
      error: expect.stringContaining('archived'),
    });
    expect(mock.commands().filter((command) => command.type === 'prompt')).toEqual([
      expect.objectContaining({ message: expect.stringContaining('Hold.') }),
    ]);
    expect(
      mock.commands().some((command) => command.type === 'steer' || command.type === 'set_model'),
    ).toBe(false);
  },
);

Then<Archive>('only the admitted dialog appears in the transcript', function () {
  expect(this.domain.sessions.snapshot(this.sessionId).view.messages).toHaveLength(2);
  this.transcript = readFileSync(this.file, 'utf8');
  expect(this.transcript.startsWith(this.prefix)).toBe(true);
  expect(this.transcript).toContain('The admitted answer is complete.');
  expect(this.transcript).not.toContain('Never dispatch');
});

When<Archive>("the archived planner's session stops", async function () {
  await this.domain.sessions.stop(this.sessionId);
});

Then<Archive>(
  'its worker exits and the session cannot reopen or change the transcript',
  async function () {
    const { sessions, mock } = this.domain;
    expect(mock.runningPids()).toEqual([]);
    expect(sessions.get(this.sessionId)).toMatchObject({
      status: 'stopped',
      session_file: this.file,
    });
    await expect(sessions.open(this.sessionId)).rejects.toThrow('archived');
    expect(readFileSync(this.file, 'utf8')).toBe(this.transcript);
    expect(sessions.snapshot(this.sessionId).view.messages).toHaveLength(2);
  },
);
