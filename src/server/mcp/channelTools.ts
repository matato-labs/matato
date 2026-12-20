import { Type } from 'typebox';

import { apiResult } from './result.ts';
import type { McpTool } from './types.ts';

const statusSchema = Type.Object(
  {
    id: Type.Optional(
      Type.Integer({ minimum: 1, description: 'Delivery receipt ID from channel_action.' }),
    ),
  },
  { additionalProperties: false },
);
const actionSchema = Type.Object(
  {
    action: Type.Literal('send'),
    text: Type.String({ minLength: 1, maxLength: 4000 }),
  },
  { additionalProperties: false },
);

const destinationsSchema = Type.Object({}, { additionalProperties: false });
const destinationSchema = Type.Object(
  {
    connection_id: Type.Integer({ minimum: 1 }),
    channel_key: Type.String({ minLength: 1, maxLength: 200 }),
    thread_key: Type.Optional(Type.String({ maxLength: 200 })),
    guild_key: Type.Optional(Type.String({ maxLength: 200 })),
  },
  { additionalProperties: false },
);
const sendSchema = Type.Object(
  {
    destination: destinationSchema,
    text: Type.String({ minLength: 1, maxLength: 4000 }),
  },
  { additionalProperties: false },
);
const receiptSchema = Type.Object(
  { id: Type.Integer({ minimum: 1 }) },
  { additionalProperties: false },
);

export const channelTools: Array<McpTool> = [
  {
    name: 'channel_status',
    label: 'Channel status',
    description:
      "Read this session's channel binding, explicit destination (to resolve 'here') and supported native actions, or a native delivery receipt's state by id. Requires a bound session; use message_destinations and message_send for explicit sending from any session.",
    parameters: statusSchema,
    execute: ({ id }, ctx) =>
      apiResult(
        ctx,
        'GET',
        id === undefined ? 'internal/channel-status' : `internal/channel-status?id=${id}`,
      ),
  },
  {
    name: 'channel_action',
    label: 'Channel action',
    description:
      "Send text to this session's bound Telegram chat. Check channel_status for the binding first. A receipt confirms acceptance, not delivery. Check channel_status with the receipt ID before retrying.",
    parameters: actionSchema,
    execute: (args, ctx) =>
      apiResult(ctx, 'POST', 'internal/channel-actions', {
        ...args,
        request_key: ctx.requestId,
      }),
  },
  {
    name: 'message_destinations',
    label: 'Message destinations',
    description:
      'Discover verified, server-allowlisted destinations for explicit sending. Returns connection_id, provider, label, channel_key, guild_key and thread_key. Requires an active bot session, but no channel binding. Resolve ambiguity with the user; never guess IDs or omit a selected thread.',
    parameters: destinationsSchema,
    execute: (_, ctx) => apiResult(ctx, 'GET', 'internal/message-destinations'),
  },
  {
    name: 'message_send',
    label: 'Send message',
    description:
      'Send text to an explicit verified destination from message_destinations or channel_status. Works in bot conversations with bridge credentials. Channel bots automatically deliver ordinary assistant replies and automation output to their bound target; do not use this tool to duplicate that output. Use explicit sends only when requested for a different destination. Preserve connection/channel/guild/thread fields exactly. Returns {id,state}, an admission receipt, not proof of delivery; the tool result is not auto-forwarded. The MCP client and request ID supply request identity; never invent a request key. No automatic retries. After ambiguity inspect message_status with the known receipt ID; otherwise reconcile before sending again, since a new tool call can duplicate delivery.',
    parameters: sendSchema,
    execute: (args, ctx) =>
      apiResult(ctx, 'POST', 'internal/message-send', { ...args, request_key: ctx.requestId }),
  },
  {
    name: 'message_status',
    label: 'Message status',
    description:
      'Read an explicit message delivery receipt {id,state} by ID from message_send. Use the bot session that sent the message. Uncertain means delivery may have occurred, not permission to retry.',
    parameters: receiptSchema,
    execute: ({ id }, ctx) => apiResult(ctx, 'GET', `internal/message-status?id=${id}`),
  },
];
