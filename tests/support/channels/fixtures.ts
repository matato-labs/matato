import type { Connection, SessionRecord } from '../../../src/shared/apiTypes.ts';
import type { TelegramMessage, TelegramUpdate } from '../../../src/channel/telegram/events.ts';
import { test as base } from '../fixtures.ts';
import { createTestBed } from '../testBed.ts';
import { createProviderServer, telegramToken } from './providerServer.ts';

export async function createChannelBed(
  options: { imports?: Array<string>; environment?: NodeJS.ProcessEnv } = {},
) {
  const provider = await createProviderServer();
  try {
    const bed = await createTestBed(
      {},
      {
        environment: { ...options.environment, MOCK_PROVIDER_URL: provider.url },
        imports: options.imports ?? [new URL('./preload.ts', import.meta.url).href],
      },
    );
    const close = bed.close;
    return Object.assign(bed, {
      provider,
      async close() {
        try {
          await close();
        } finally {
          await provider.close();
        }
      },
    });
  } catch (error) {
    await provider.close();
    throw error;
  }
}

export type ChannelTestBed = Awaited<ReturnType<typeof createChannelBed>>;
export type ChannelConnection = Connection & { agent_id: number; epoch: number };

export const test = base.extend<{ channelBed: ChannelTestBed }>({
  channelBed: async ({ task: _task }, use) => {
    const bed = await createChannelBed();
    try {
      await use(bed);
    } finally {
      await bed.close();
    }
  },
});

export async function connectIntegration(bed: ChannelTestBed): Promise<ChannelConnection> {
  const { connection } = await bed.json<{ connection: ChannelConnection }>('/api/ui/connections', {
    method: 'POST',
    json: {
      provider: 'telegram',
      bot_token: telegramToken,
      allowed_sender_ids: ['42'],
    },
  });
  return connection;
}

export async function conversationFor(bed: ChannelTestBed, connection: ChannelConnection) {
  const { session } = await bed.json<{ session: SessionRecord }>('/api/ui/sessions', {
    method: 'POST',
    json: { agent_id: connection.agent_id },
  });
  return session;
}

export function outgoingMessages(bed: ChannelTestBed) {
  return bed.provider.requests.filter(
    (request) => request.method === 'POST' && request.path === '/sendMessage',
  );
}

export function telegramUpdate(
  updateId = 1,
  message: Partial<TelegramMessage> = {},
): TelegramUpdate {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      from: { id: 42 },
      chat: { id: 42, type: 'private' },
      text: 'Plan a Berlin weekend.',
      ...message,
    },
  };
}

export function receiveMessage(
  bed: ChannelTestBed,
  { id = 1, channelId = '42', text = 'Plan a Berlin weekend.' } = {},
): void {
  bed.provider.telegram.push(
    telegramUpdate(id, { chat: { id: Number(channelId), type: 'private' }, text }),
  );
}
