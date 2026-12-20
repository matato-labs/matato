import { createConversation } from '../../support/fixtures.ts';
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
  test,
} from '../../support/channels/fixtures.ts';

const provider = 'telegram' as const;

test.concurrent(
  'Telegram delegated results return to the original route after another conversation uses the bot',
  { timeout: 20_000 },
  async ({ channelBed: bed, expect }) => {
    const connection = await connectIntegration(bed, provider);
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
    await receiveMessage(bed, provider);
    await expect
      .poll(async () => (await snapshot(bed, recipient.session.id)).view.dialog, { timeout: 5000 })
      .toMatchObject({ id: 'hold' });
    await expect.poll(() => outgoingMessages(bed, provider), { timeout: 5000 }).toHaveLength(1);

    bed.provider.telegram.push(
      telegramUpdate(2, {
        chat: { id: -100, type: 'supergroup' },
        text: 'Another conversation needs help.',
      }),
    );
    await expect.poll(() => outgoingMessages(bed, provider), { timeout: 5000 }).toHaveLength(2);
    await confirmTurn(bed, recipient.session.id);

    await expect.poll(() => outgoingMessages(bed, provider), { timeout: 7000 }).toHaveLength(3);
    const replies = outgoingMessages(bed, provider).map((request) => ({
      route: request.body.chat_id,
      text: request.body.text,
    }));
    const original = '42';
    const other = '-100';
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
