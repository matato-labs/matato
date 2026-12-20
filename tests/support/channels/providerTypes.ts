import type { JsonObject, JsonValue } from '../../../src/channel/jsonTypes.ts';

import type { TelegramUpdate } from '../../../src/channel/telegram/events.ts';

export type { JsonObject, JsonValue, TelegramUpdate };

export const telegramToken = '123:test-token';

export const telegramBotId = 9000;

export interface ProviderRequest {
  provider: 'telegram';
  method: string;
  path: string;
  body: JsonObject;
}

export interface ProviderReply {
  status: number;
  body: JsonValue;
}

export interface HeldProviderRequest {
  received: Promise<ProviderRequest>;
  aborted: Promise<void>;
  release(): void;
}

export interface ProviderServer {
  url: string;
  requests: Array<ProviderRequest>;
  telegram: { push(...updates: Array<TelegramUpdate>): void };
  holdNext(provider: ProviderRequest['provider'], path: string): HeldProviderRequest;
  replyOnce(provider: ProviderRequest['provider'], path: string, response: ProviderReply): void;
  close(): Promise<void>;
}

export type HttpReply =
  | ProviderReply
  | { status: number; body: { ok: true; result: Array<TelegramUpdate> } };

export const unsupportedRoute: ProviderReply = {
  status: 404,
  body: { error: 'unsupported_route' },
};
