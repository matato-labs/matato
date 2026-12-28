import { Then, When } from '@cucumber/cucumber';
import Database from 'better-sqlite3';
import { expect } from 'expect';
import { join } from 'node:path';
import type { JsonValue } from '../../../src/channel/jsonTypes.ts';
import type { ResultOf, ScenarioWorld } from '../../support/channels/fixtures.ts';
import {
  connectIntegration,
  outgoingMessages,
  receiveMessage,
} from '../../support/channels/fixtures.ts';

async function deliveryRecoveryEncountersAStoredUnsupportedOperation(this: ScenarioWorld) {
  const bed = this.channelBed;

  bed.pi.configure({ turns: [{ text: 'A completed reply.' }] });
  const connection = await connectIntegration(bed);
  receiveMessage(bed);
  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(1), {
    timeout: 5000,
  });
  await bed.cli.stop();
  const database = new Database(
    join(bed.environment.HOME!, '.config', 'matato-dev', 'matato.sqlite3'),
  );
  return { database, connection, bed };
}
When(
  'delivery recovery encounters a stored unsupported operation',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await deliveryRecoveryEncountersAStoredUnsupportedOperation.call(this);
  },
);

Then(
  'recovery rejects a persisted unsupported operation before transport and still sends text',
  { timeout: 45000 },
  async function (this: ResultOf<typeof deliveryRecoveryEncountersAStoredUnsupportedOperation>) {
    const { database, connection, bed } = this.result;

    try {
      database
        .prepare(
          `INSERT INTO channel_deliveries
       (connection_id, binding_id, source_key, purpose, connection_epoch, binding_epoch,
        destination, state, operation, error, parts, current_part, inserted_at, updated_at)
       SELECT connection_id, binding_id, 'legacy-operation', purpose, connection_epoch, binding_epoch,
        destination, 'pending', 'upload', NULL,
        json_set(parts, '$[0].state', 'pending', '$[0].attempts', 0,
         '$[0].message_key', NULL, '$[0].history', json('[]')), 0, inserted_at, updated_at
       FROM channel_deliveries WHERE connection_id = ? AND purpose = 'reply' LIMIT 1`,
        )
        .run(connection.id);

      await bed.restart();
      bed.pi.configure({ turns: [{ text: 'Text still works.' }] });
      const legacy = database.prepare<[], { state: string; error: string }>(
        "SELECT state, error FROM channel_deliveries WHERE source_key = 'legacy-operation'",
      );
      await bed.eventually(
        async () =>
          expect(legacy.get()).toEqual({
            state: 'rejected',
            error: 'unsupported_delivery',
          }),
        { timeout: 5000 },
      );
      expect(outgoingMessages(bed)).toHaveLength(1);
      const untouched = database
        .prepare<[], { parts: string }>(
          "SELECT parts FROM channel_deliveries WHERE source_key = 'legacy-operation'",
        )
        .get()!;
      expect(JSON.parse(untouched.parts)).toMatchObject([
        { state: 'pending', attempts: 0, history: [] },
      ]);

      receiveMessage(bed, { id: 2 });
      await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(2), {
        timeout: 5000,
      });
      expect(outgoingMessages(bed)[1].body.text).toBe('Text still works.');
    } finally {
      database.close();
    }
  },
);

const provider = 'telegram' as const;

async function telegramReceivesAReplyAfterVariant(this: ScenarioWorld, variant: string) {
  const bed = this.channelBed;
  const variants = {
    'server failure': { name: 'server failure', status: 500 },
    'credential rejection': { name: 'credential rejection', status: 401 },
    'invalid receipt': { name: 'invalid receipt', status: 200 },
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const { status } = variants[variant as keyof typeof variants];

  bed.pi.configure({ turns: [{ text: 'Do not send this twice.' }] });
  await connectIntegration(bed);
  const path = '/sendMessage';
  const body: JsonValue = { ok: true, result: { message_id: -1 } };
  bed.provider.replyOnce(provider, path, { status, body });

  receiveMessage(bed);

  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(1), {
    timeout: 5000,
  });
  await bed.restart();
  bed.pi.configure({ turns: [{ text: 'Another route still works.' }] });
  receiveMessage(bed, { id: 2, channelId: '43' });

  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(2), {
    timeout: 5000,
  });
  const requests = outgoingMessages(bed);
  return { requests, path, bed };
}
When(
  'Telegram receives a reply after {string}',
  { timeout: 45000 },
  async function (this: ScenarioWorld, variant: string) {
    this.result = await telegramReceivesAReplyAfterVariant.call(this, variant);
  },
);

Then(
  'Telegram does not replay the reply after restart',
  { timeout: 45000 },
  async function (this: ResultOf<typeof telegramReceivesAReplyAfterVariant>) {
    const { requests, path, bed } = this.result;

    expect(requests[0]).toMatchObject({
      path,
      body: { chat_id: '42' },
    });
    expect(requests[1]).toMatchObject({
      body: { chat_id: '43', text: 'Another route still works.' },
    });
    expect(bed.pi.commands().filter((command) => command.type === 'prompt')).toHaveLength(2);
  },
);

async function telegramRateLimitsAReply(this: ScenarioWorld) {
  const bed = this.channelBed;

  bed.pi.configure({ turns: [{ text: 'A rate-limited reply.' }] });
  await connectIntegration(bed);
  const path = '/sendMessage';
  bed.provider.replyOnce(provider, path, {
    status: 429,
    body: { ok: false, parameters: { retry_after: 1 } },
  });

  receiveMessage(bed);

  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(2), {
    timeout: 7000,
  });
  const [first, retry] = outgoingMessages(bed);
  return { retry, first, bed };
}
When('Telegram rate limits a reply', { timeout: 45000 }, async function (this: ScenarioWorld) {
  this.result = await telegramRateLimitsAReply.call(this);
});

Then(
  'Telegram retries a rate-limited reply without rerunning the Pi turn',
  { timeout: 45000 },
  async function (this: ResultOf<typeof telegramRateLimitsAReply>) {
    const { retry, first, bed } = this.result;

    expect(retry).toEqual(first);
    expect(bed.pi.commands().filter((command) => command.type === 'prompt')).toHaveLength(1);
  },
);
