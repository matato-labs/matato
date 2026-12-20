import { Type } from 'typebox';
import { Value } from 'typebox/value';

import { actionBody, actionFields } from '../api/schema.ts';
import { apiResult } from './result.ts';
import { message, type McpTool } from './types.ts';

const statusSchema = Type.Object(
  {
    id: Type.Optional(
      Type.Integer({ minimum: 1, description: 'Delivery receipt ID from channel_action.' }),
    ),
  },
  { additionalProperties: false },
);
const messageId = Type.String({ pattern: '^[0-9]{1,20}$' });
const limit = Type.Optional(Type.Integer({ minimum: 1, maximum: 50 }));
// Pi providers need a flat root object. Use the API's variants to check field combinations.
const actionVariants = Type.Unsafe(actionBody);
const actionSchema = Type.Object(
  {
    action: Type.Enum(Object.keys(actionFields)),
    text: Type.Optional(
      Type.String({
        minLength: 1,
        maxLength: 4000,
        description: 'Required for send or edit (edit: at most 2000 characters).',
      }),
    ),
    external_message_key: Type.Optional(messageId),
    member_id: Type.Optional(messageId),
    role_id: Type.Optional(messageId),
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 100 })),
    query: Type.Optional(Type.String({ minLength: 1, maxLength: 100 })),
    limit,
    before: Type.Optional(messageId),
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
      "Native platform actions only in this session's exact host-derived binding. Check channel_status for configured action names first. send/edit require text; edit/pin/unpin/delete_message/create_thread require external_message_key; create_thread also requires name; member_info requires member_id; search_members requires query; add_role/remove_role require member_id and role_id. Omit fields unrelated to the selected action. list_guilds and list_channels return only the bound guild/channel; members and roles are policy-scoped. REST mutations require configured permission and return admission receipts, not proof of delivery. Never supply a destination, guild, token, URL or filesystem path. No automatic retries; inspect status after ambiguity.",
    parameters: actionSchema,
    execute: async (args, ctx) => {
      if (
        !Value.Check(actionVariants, args) ||
        (args.action === 'edit' &&
          typeof args.text === 'string' &&
          Array.from(args.text).length > 2000)
      )
        return message('Invalid channel action parameters.', true);
      return apiResult(ctx, 'POST', 'internal/channel-actions', {
        ...args,
        request_key: ctx.requestId,
      });
    },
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
