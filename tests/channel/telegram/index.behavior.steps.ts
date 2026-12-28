import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import type { Snapshot } from '../../../src/shared/apiTypes.ts';
import type { ResultOf, ScenarioWorld } from '../../support/channels/fixtures.ts';
import {
  type ChannelConnection,
  connectIntegration,
  conversationFor,
  outgoingMessages,
  telegramUpdate,
} from '../../support/channels/fixtures.ts';
import { clearKeyring, failKeyring, keyringAccesses } from '../../support/security/keyring.ts';
import { containsReply } from '../../support/webSocket.ts';

async function anIncomingTelegramConversationResumesAfterRestart(this: ScenarioWorld) {
  const bed = this.channelBed;

  bed.pi.configure({ turns: [{ text: 'Visit Museum Island.' }] });
  const connection = await connectIntegration(bed);
  const session = await conversationFor(bed, connection);
  const events = await bed.events(session.id);
  await events.waitFor((frame) => frame.type === 'snapshot');
  const update = telegramUpdate();

  bed.provider.telegram.push(update, update);

  const answer = await events.waitFor((frame) => containsReply(frame, 'Visit Museum Island.'));
  expect(answer.type).toBe('change');
  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(1), {
    timeout: 5000,
  });
  expect(outgoingMessages(bed)[0].body).toEqual({
    chat_id: '42',
    text: 'Visit Museum Island.',
  });
  await bed.eventually(
    async () =>
      expect(
        bed.provider.requests
          .filter((request) => request.path === '/setMessageReaction')
          .map((request) => request.body.reaction),
      ).toContainEqual([{ type: 'emoji', emoji: '👍' }]),
    { timeout: 5000 },
  );
  const prompts = bed.pi.commands().filter((command) => command.type === 'prompt');
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toMatchObject({
    message: expect.stringContaining(
      '"origin":"channel","channel":{"platform":"telegram","actorId":"42","actorType":"user","audience":"private","channelId":"42"}',
    ),
  });

  await bed.restart();
  bed.pi.configure({ turns: [{ text: 'Walk in Tiergarten.' }] });
  bed.provider.telegram.push(telegramUpdate(2, { text: 'What else?' }));
  return { bed, session };
}
When(
  'an incoming Telegram conversation resumes after restart',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await anIncomingTelegramConversationResumesAfterRestart.call(this);
  },
);

Then(
  'Telegram messages stream to the UI, reply once, and resume without replay after restart',
  { timeout: 45000 },
  async function (this: ResultOf<typeof anIncomingTelegramConversationResumesAfterRestart>) {
    const { bed, session } = this.result;

    await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(2), {
      timeout: 5000,
    });
    expect(outgoingMessages(bed)[1].body.text).toBe('Walk in Tiergarten.');
    expect(bed.pi.commands().filter((command) => command.type === 'prompt')).toHaveLength(2);
    expect(
      bed.provider.requests
        .filter((request) => request.path === '/getUpdates')
        .map((request) => request.body.offset),
    ).toContain(2);
    expect(
      (await bed.json<Snapshot>(`/api/ui/sessions/${session.id}/snapshot`)).view.messages,
    ).toHaveLength(4);
  },
);

async function theTelegramKeyringBecomesUnavailableWhileVariant(
  this: ScenarioWorld,
  variant: string,
) {
  const bed = this.channelBed;
  const variants = {
    running: 'running',
    restarting: 'restarting',
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const phase = variants[variant as keyof typeof variants];

  const connection = await connectIntegration(bed);
  const reads = () => keyringAccesses(bed).filter(({ operation }) => operation === 'get').length;
  const before = reads();

  failKeyring(bed, 'get', 'Keyring unavailable');
  if (phase === 'restarting') await bed.restart();

  await bed.eventually(async () => expect(await reads()).toBeGreaterThan(before + 1), {
    timeout: 5000,
  });
  const status = await bed.json<{ connections: Array<ChannelConnection> }>('/api/ui/connections');
  expect(status.connections[0]).toMatchObject({ state: 'connected', epoch: connection.epoch });

  bed.pi.configure({ turns: [{ text: 'Back online.' }] });
  const polls = () => bed.provider.requests.filter(({ path }) => path === '/getUpdates').length;
  const paused = polls();
  const attempts = reads();

  bed.provider.telegram.push(telegramUpdate());
  await bed.eventually(async () => expect(await reads()).toBeGreaterThan(attempts), {
    timeout: 5000,
  });
  expect(polls()).toBe(paused);
  expect(outgoingMessages(bed)).toHaveLength(0);

  failKeyring(bed);
  return { bed };
}
When(
  'the Telegram keyring becomes unavailable while {string}',
  { timeout: 45000 },
  async function (this: ScenarioWorld, variant: string) {
    this.result = await theTelegramKeyringBecomesUnavailableWhileVariant.call(this, variant);
  },
);

Then(
  'Telegram resumes without losing the connection',
  { timeout: 45000 },
  async function (this: ResultOf<typeof theTelegramKeyringBecomesUnavailableWhileVariant>) {
    const { bed } = this.result;

    await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(1), {
      timeout: 6000,
    });
    expect(outgoingMessages(bed)[0].body.text).toBe('Back online.');
  },
);

async function aTelegramTokenDisappearsFromTheKeyring(this: ScenarioWorld) {
  const bed = this.channelBed;

  const connection = await connectIntegration(bed);
  clearKeyring(bed);
  return { bed, connection };
}
When(
  'a Telegram token disappears from the keyring',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aTelegramTokenDisappearsFromTheKeyring.call(this);
  },
);

Then(
  'Telegram disconnects when the saved token is missing from the keyring',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aTelegramTokenDisappearsFromTheKeyring>) {
    const { bed, connection } = this.result;

    await bed.eventually(
      async () =>
        expect(
          await (async () => {
            const status = await bed.json<{ connections: Array<ChannelConnection> }>(
              '/api/ui/connections',
            );

            return status.connections[0];
          })(),
        ).toMatchObject({ state: 'disconnected', epoch: connection.epoch + 1 }),
      { timeout: 5000 },
    );
  },
);

async function telegramPollsABatchOfUnsupportedAndCaptionedUpdates(this: ScenarioWorld) {
  const bed = this.channelBed;

  bed.pi.configure({ turns: [{ text: 'Authorized reply.' }] });
  await connectIntegration(bed);

  const attachment = {
    update_id: 5,
    message: {
      ...telegramUpdate(5, { text: undefined }).message,
      document: { file_id: 'ignored' },
    },
  };
  const caption = {
    update_id: 6,
    message: {
      ...telegramUpdate(6, { text: undefined, caption: 'Use this caption as text.' }).message,
      photo: [{ file_id: 'ignored-image' }],
    },
  };

  bed.provider.telegram.push(
    telegramUpdate(1, { from: { id: 99 } }),
    telegramUpdate(2, { sender_chat: { id: 99 } }),
    telegramUpdate(3, { message_id: undefined }),
    { update_id: 4, edited_message: telegramUpdate().message },
    attachment,
    caption,
  );

  // Rejected updates consume admission scans before the caption can reach Pi.
  await bed.eventually(
    async () =>
      expect(bed.pi.commands().filter((command) => command.type === 'prompt')).toHaveLength(1),
    { timeout: 5000 },
  );
  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(1), {
    timeout: 5000,
  });
  expect(outgoingMessages(bed)[0].body.text).toBe('Authorized reply.');
  const prompts = bed.pi.commands().filter((command) => command.type === 'prompt');
  return { prompts, bed };
}
When(
  'Telegram polls a batch of unsupported and captioned updates',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await telegramPollsABatchOfUnsupportedAndCaptionedUpdates.call(this);
  },
);

Then(
  'Telegram ignores unauthorized, malformed, edited, and attachment-only messages but admits caption text',
  { timeout: 45000 },
  async function (this: ResultOf<typeof telegramPollsABatchOfUnsupportedAndCaptionedUpdates>) {
    const { prompts, bed } = this.result;

    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toMatchObject({
      message: expect.stringContaining('Use this caption as text.'),
    });
    expect(prompts[0]).not.toHaveProperty('images');
    expect(bed.provider.requests.some((request) => request.path === '/getFile')).toBe(false);
  },
);

async function aBotRepliesInATelegramForumTopic(this: ScenarioWorld) {
  const bed = this.channelBed;

  bed.pi.configure({ turns: [{ text: 'A reply for this topic.' }] });
  await connectIntegration(bed);

  bed.provider.telegram.push(
    telegramUpdate(1, {
      chat: { id: -100, type: 'supergroup' },
      message_thread_id: 7,
    }),
  );
  return { bed };
}
When(
  'a bot replies in a Telegram forum topic',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aBotRepliesInATelegramForumTopic.call(this);
  },
);

Then(
  'Telegram forum replies preserve the topic and mark the audience as shared',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aBotRepliesInATelegramForumTopic>) {
    const { bed } = this.result;

    await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(1), {
      timeout: 5000,
    });
    expect(outgoingMessages(bed)[0].body).toEqual({
      chat_id: '-100',
      message_thread_id: '7',
      text: 'A reply for this topic.',
    });
    expect(bed.pi.commands().filter((command) => command.type === 'prompt')[0]).toMatchObject({
      message: expect.stringContaining('"audience":"shared","channelId":"-100","threadId":"7"'),
    });
  },
);

async function aUserControlsAnActiveTurnFromTelegram(this: ScenarioWorld) {
  const bed = this.channelBed;

  bed.pi.configure({ turns: [{ hold: true }] });
  const connection = await connectIntegration(bed);
  const session = await conversationFor(bed, connection);
  const snapshotPath = `/api/ui/sessions/${session.id}/snapshot`;

  bed.provider.telegram.push(telegramUpdate(1, { text: '/help' }), {
    update_id: 2,
    callback_query: {
      id: 'status-query',
      from: { id: 42 },
      message: telegramUpdate().message,
      data: '/status',
    },
  });

  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(2), {
    timeout: 5000,
  });
  expect(
    outgoingMessages(bed)
      .map((request) => request.body.text)
      .join('\n'),
  ).toContain('Route ');
  expect(
    bed.provider.requests.filter((request) => request.path === '/answerCallbackQuery'),
  ).toMatchObject([{ body: { callback_query_id: 'status-query' } }]);
  expect(bed.pi.records()).toEqual([]);

  bed.provider.telegram.push(telegramUpdate(3, { text: 'Keep working.' }));
  await bed.eventually(
    async () => expect((await bed.json<Snapshot>(snapshotPath)).view.status).toBe('working'),
    { timeout: 5000 },
  );
  bed.provider.telegram.push(telegramUpdate(4, { text: '/stop' }));

  await bed.eventually(
    async () =>
      expect(
        outgoingMessages(bed)
          .map((request) => request.body.text)
          .join('\n'),
      ).toContain('History is preserved.'),
    { timeout: 5000 },
  );
  const { view } = await bed.json<Snapshot>(snapshotPath);
  return { view, bed };
}
When(
  'a user controls an active turn from Telegram',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aUserControlsAnActiveTurnFromTelegram.call(this);
  },
);

Then(
  'Telegram controls acknowledge callbacks without Pi and stop an active turn without deleting history',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aUserControlsAnActiveTurnFromTelegram>) {
    const { view, bed } = this.result;

    expect(view.status).toBe('stopped');
    expect(view.messages.map((message) => message.role)).toEqual(['user']);
    expect(bed.pi.runningPids()).toEqual([]);
  },
);
