import { After, Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { fn, spyOn, type Mock } from 'jest-mock';

import type {
  BotMessagesDependencies,
  MessageReceipt,
} from '../../../src/domain/botMessages/index.ts';
import { createBotMessages } from '../../../src/domain/botMessages/index.ts';
import { createDomainFixture, type BotDomainFixture } from '../../support/bots/domainFixture.ts';

type Reservation = NonNullable<BotMessagesDependencies['onMessageQueued']>;
type Delegation = Awaited<ReturnType<BotDomainFixture['send']>>;

interface Admission {
  bots: BotDomainFixture;
  reserve: Mock<Reservation>;
  send: BotDomainFixture['send'];
  release: () => void;
  rejection: Promise<void>;
  first: MessageReceipt;
  admitted: Delegation;
  duplicate: Delegation;
}

Given<Admission>('a working sender with a recipient and a specialist', function () {
  this.bots = createDomainFixture();
  this.reserve = fn<Reservation>();
});

After<Admission>('@botMessageAdmission', function () {
  this.bots?.database.close();
});

function gate() {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function delegation(
  bots: BotDomainFixture,
  reserve: Mock<Reservation>,
  botIds: Array<number>,
  message: string,
) {
  const service = createBotMessages({ ...bots.dependencies, onMessageQueued: reserve });
  return () =>
    service.sendMessage(bots.sender.session.id, { bot_ids: botIds.map(String), message });
}

Given<Admission>(
  /^a delegation paused during (recipient lookup|active source lookup)$/,
  async function (lookup: string) {
    const { bots } = this;
    const entered = gate();
    const released = gate();
    const pause = async () => {
      entered.resolve();
      await released.promise;
    };
    const roster = await bots.dependencies.agents.list();
    const turn = await bots.sessions.activeTurn(bots.sender.session.id);
    const spy =
      lookup === 'recipient lookup'
        ? spyOn(bots.dependencies.agents, 'list').mockImplementationOnce(async () => {
            await pause();
            return roster;
          })
        : spyOn(bots.sessions, 'activeTurn').mockImplementationOnce(async () => {
            await pause();
            return turn;
          });
    this.release = () => {
      spy.mockRestore();
      released.resolve();
    };
    this.send = delegation(bots, this.reserve, [bots.recipient.agent.id], 'Stale research.');
    this.rejection = expect(this.send()).rejects.toThrow('generation changed');
    await entered.promise;
  },
);

When<Admission>('the sender generation changes before the lookup returns', function () {
  this.bots.peer.generation = 'generation2';
  this.release();
});

Then<Admission>(
  'the stale delegation is rejected without reserving or admitting work',
  async function () {
    await this.rejection;
    expect(this.bots.repositories.botMessages.list()).toEqual([]);
    expect(this.reserve).not.toHaveBeenCalled();
  },
);

When<Admission>('the sender retries the delegation', async function () {
  this.admitted = await this.send();
});

Then<Admission>('only the new generation reserves and admits the delegation', function () {
  const repository = this.bots.repositories.botMessages;
  expect(repository.get(this.admitted.messages[0].parentId!)).toMatchObject({
    generation: 'generation2',
  });
  expect(this.reserve).toHaveBeenCalledTimes(1);
  expect(repository.list()).toHaveLength(2);
});

Given<Admission>('the sender has delegated museum research', async function () {
  this.first = (await this.bots.send()).messages[0];
});

When<Admission>('the sender repeats the museum request', async function () {
  this.duplicate = await this.bots.send();
});

Then<Admission>('the sender receives the original message ID', function () {
  expect(this.duplicate.messages[0].messageId).toBe(this.first.messageId);
});

When<Admission>('the next sender generation repeats the museum request', async function () {
  this.bots.peer.generation = 'generation2';
  this.admitted = await this.bots.send();
});

Then<Admission>('each generation has its own research message tree', function () {
  const second = this.admitted.messages[0];
  const repository = this.bots.repositories.botMessages;
  expect(second.messageId).not.toBe(this.first.messageId);
  expect(second.parentId).not.toBe(this.first.parentId);
  expect(
    repository
      .list({ parentId: null })
      .map((root) => root.generation)
      .sort(),
  ).toEqual(['generation1', 'generation2']);
  expect(repository.list({ childrenOnly: true })).toHaveLength(2);
});

Given<Admission>(
  'the specialist cannot reserve a continuation for a two-recipient delegation',
  async function () {
    const { bots } = this;
    const source = await bots.sessions.activeTurn(bots.sender.session.id);
    this.reserve.mockImplementation((message, turn) => {
      expect(bots.database.sqlite.inTransaction).toBe(true);
      expect(bots.repositories.botMessages.get(message.id)).toEqual(message);
      expect(turn).toEqual(source);
      if (message.recipientId === bots.specialist.agent.id) throw new Error('Reservation failed');
    });
    this.send = delegation(
      bots,
      this.reserve,
      [bots.recipient.agent.id, bots.specialist.agent.id],
      'Research both topics.',
    );
  },
);

When<Admission>('the sender delegates both topics', async function () {
  await expect(this.send()).rejects.toThrow('Reservation failed');
});

Then<Admission>('neither the delegation nor any recipient work is committed', function () {
  expect(this.reserve).toHaveBeenCalledTimes(2);
  expect(this.bots.repositories.botMessages.list()).toEqual([]);
  expect(this.bots.repositories.sessions.turns()).toHaveLength(1);
  expect(this.bots.sessions.submitTurn).not.toHaveBeenCalled();
});

When<Admission>('the reservation succeeds and the sender retries twice', async function () {
  this.reserve.mockImplementation(() => {});
  this.admitted = await this.send();
  this.duplicate = await this.send();
});

Then<Admission>('both retries return the same complete delegation tree', function () {
  const repository = this.bots.repositories.botMessages;
  expect(this.duplicate).toEqual(this.admitted);
  expect(repository.list({ parentId: null })).toHaveLength(1);
  expect(
    repository
      .list({ childrenOnly: true })
      .map((message) => message.id)
      .sort(),
  ).toEqual(this.admitted.messages.map((message) => message.messageId).sort());
  expect(this.reserve).toHaveBeenCalledTimes(4);
});
