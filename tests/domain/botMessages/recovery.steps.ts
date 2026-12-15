import { After, Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { mocked, spyOn } from 'jest-mock';

import { BotTurnRejectedError, createBotMessages } from '../../../src/domain/botMessages/index.ts';
import type { Turn } from '../../../src/domain/sessions/index.ts';
import { createDomainFixture, type BotDomainFixture } from '../../support/bots/domainFixture.ts';

interface Recovery {
  bots: BotDomainFixture;
  messageId: string;
  resultKey: string;
  result: Turn;
  restoreUpdates: () => void;
  recovered: BotDomainFixture['service'];
}

Given<Recovery>('a recipient completed the museum research request', async function () {
  const bots = createDomainFixture();
  this.bots = bots;
  this.messageId = (await bots.send()).messages[0].messageId;
  this.resultKey = `bot-result:${this.messageId}`;
  await bots.service.tick();
  const turn = bots.repositories.sessions.bySource(`bot-message:${this.messageId}`)!;
  bots.repositories.sessions.changeTurn(
    turn.id,
    {
      status: 'completed',
      result: { role: 'assistant', content: 'Museum opening hours.', stopReason: 'stop' },
    },
    ['queued'],
  );
});

After<Recovery>('@botMessageRecovery', function () {
  this.bots?.database.close();
});

Given<Recovery>(
  'the sender has no result and delivery acknowledgements cannot be saved',
  function () {
    const repository = this.bots.repositories.botMessages;
    const update = repository.update;
    const blocked = spyOn(repository, 'update').mockImplementation((id, changes) => {
      if (['consumed', 'uncertain'].includes(changes.deliveryStatus ?? ''))
        throw new Error('Process stopped before acknowledgement');
      return update(id, changes);
    });
    this.restoreUpdates = () => blocked.mockRestore();
    expect(this.bots.repositories.sessions.bySource(this.resultKey)).toBeNull();
  },
);

When<Recovery>('result delivery stops before acknowledgement', async function () {
  await expect(this.bots.service.tick()).rejects.toThrow('Process stopped before acknowledgement');
});

Then<Recovery>('the sender has one queued result but delivery is still in progress', function () {
  const { bots } = this;
  this.result = bots.repositories.sessions.bySource(this.resultKey)!;
  expect(this.result).toMatchObject({ source_kind: 'bot_result', status: 'queued' });
  expect(this.result.input.message).toContain('Museum opening hours.');
  expect(bots.repositories.botMessages.get(this.messageId)).toMatchObject({
    status: 'completed',
    deliveryStatus: 'sending',
  });
  expect(bots.sessions.submitTurn).toHaveBeenCalledTimes(2);
});

When<Recovery>('the bot message service restarts and recovers', async function () {
  this.restoreUpdates();
  this.recovered = createBotMessages(this.bots.dependencies);
  await this.recovered.recover();
});

Then<Recovery>('recovery acknowledges the original queued result', function () {
  const { repositories } = this.bots;
  expect(repositories.botMessages.get(this.messageId)).toMatchObject({
    status: 'completed',
    deliveryStatus: 'consumed',
  });
  expect(repositories.sessions.bySource(this.result.source_key)).toEqual(this.result);
});

When<Recovery>(
  'the service checks delivery again before and after another recovery',
  async function () {
    await this.recovered.tick();
    await this.recovered.recover();
    await this.recovered.tick();
  },
);

Then<Recovery>('the original result remains consumed without any duplicate turn', function () {
  const { repositories } = this.bots;
  expect(this.bots.sessions.submitTurn).toHaveBeenCalledTimes(2);
  expect(
    repositories.sessions
      .turns()
      .map((turn) => turn.source_kind)
      .sort(),
  ).toEqual(['bot_message', 'bot_result', 'web']);
  expect(repositories.sessions.bySource(this.result.source_key)).toEqual(this.result);
  expect(repositories.botMessages.get(this.messageId)!.deliveryStatus).toBe('consumed');
});

Given<Recovery>(
  /^the next result submission encounters (a definite rejection|an ambiguous transport failure)$/,
  function (failure: string) {
    const error =
      failure === 'a definite rejection'
        ? new BotTurnRejectedError('Admission queue full')
        : new Error('Socket closed after writing');
    mocked(this.bots.sessions.submitTurn).mockImplementationOnce(() => {
      throw error;
    });
  },
);

When<Recovery>('the service attempts to deliver the research result', async function () {
  await this.bots.service.tick();
});

Then<Recovery>(
  'delivery is {string} with the research intact and no result turn',
  function (deliveryStatus: string) {
    const { bots } = this;
    expect(bots.repositories.botMessages.get(this.messageId)).toMatchObject({
      status: 'completed',
      deliveryStatus,
      result: expect.stringContaining('Museum opening hours.'),
    });
    expect(bots.repositories.sessions.bySource(this.resultKey)).toBeNull();
    expect(bots.sessions.submitTurn).toHaveBeenCalledTimes(2);
  },
);

When<Recovery>('the bot message service recovers and checks delivery twice', async function () {
  const recovered = createBotMessages(this.bots.dependencies);
  await recovered.recover();
  await recovered.tick();
  await recovered.recover();
  await recovered.tick();
});

Then<Recovery>(
  'delivery is {string} with {int} queued results and {int} total turn submissions',
  function (status: string, count: number, attempts: number) {
    const { bots } = this;
    expect(bots.repositories.botMessages.get(this.messageId)!.deliveryStatus).toBe(status);
    const turns = bots.repositories.sessions.turns();
    const results = turns.filter((turn) => turn.source_kind === 'bot_result');
    expect(results).toHaveLength(count);
    if (count) {
      expect(results[0]).toMatchObject({ source_key: this.resultKey, status: 'queued' });
      expect(results[0].input.message).toContain('Museum opening hours.');
    }
    expect(bots.sessions.submitTurn).toHaveBeenCalledTimes(attempts);
    expect(turns.filter((turn) => turn.source_kind === 'bot_message')).toHaveLength(1);
  },
);
