import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import type { ResultOf, ScenarioWorld } from '../../support/channels/fixtures.ts';
import {
  botMessage,
  confirmTurn,
  holdForConfirmation,
  promptsFor,
  snapshot,
} from '../../support/bots/fixtures.ts';
import {
  connectIntegration,
  conversationFor,
  outgoingMessages,
  receiveMessage,
  telegramUpdate,
} from '../../support/channels/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';

async function aDelegatedTelegramAnswerArrivesAfterARouteChange(this: ScenarioWorld) {
  const bed = this.channelBed;

  const connection = await connectIntegration(bed);
  const source = await conversationFor(bed, connection);
  const recipient = await createConversation(bed, { name: 'Museum researcher' });
  bed.pi.configure({
    sessions: {
      [source.id]: {
        turns: [
          { requests: [botMessage(recipient)], text: 'Working on the original request.' },
          { text: 'The other request is acknowledged.' },
          { text: 'Delegated answer for the original request.' },
        ],
      },
      [recipient.session.id]: { turns: [holdForConfirmation('Museum opening hours checked.')] },
    },
  });
  receiveMessage(bed);
  await bed.eventually(
    async () =>
      expect((await snapshot(bed, recipient.session.id)).view.dialog).toMatchObject({ id: 'hold' }),
    { timeout: 5000 },
  );
  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(1), {
    timeout: 5000,
  });

  bed.provider.telegram.push(
    telegramUpdate(2, {
      chat: { id: -100, type: 'supergroup' },
      text: 'Another conversation needs help.',
    }),
  );
  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(2), {
    timeout: 5000,
  });
  await confirmTurn(bed, recipient.session.id);

  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(3), {
    timeout: 7000,
  });
  const replies = outgoingMessages(bed).map((request) => ({
    route: request.body.chat_id,
    text: request.body.text,
  }));
  const original = '42';
  const other = '-100';
  return { replies, original, other, bed, source, recipient };
}
When(
  'a delegated Telegram answer arrives after a route change',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aDelegatedTelegramAnswerArrivesAfterARouteChange.call(this);
  },
);

Then(
  'Telegram delegated results return to the original route after another conversation uses the bot',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aDelegatedTelegramAnswerArrivesAfterARouteChange>) {
    const { replies, original, other, bed, source, recipient } = this.result;

    expect(replies).toEqual([
      { route: original, text: 'Working on the original request.' },
      { route: other, text: 'The other request is acknowledged.' },
      { route: original, text: 'Delegated answer for the original request.' },
    ]);
    expect(promptsFor(bed, source.id)).toHaveLength(3);
    expect(promptsFor(bed, source.id)[2].message).toContain('"origin":"bot_result"');
    expect(promptsFor(bed, recipient.session.id)).toHaveLength(1);
  },
);
