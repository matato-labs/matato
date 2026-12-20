import { After, Given, Then, When } from '@cucumber/cucumber';
import { eq } from 'drizzle-orm';
import assert from 'node:assert/strict';

import { createAgentDeletionRepository } from '../../src/storage/agentDeletionRepository.ts';
import { createChannelsRepository } from '../../src/storage/channelsRepository.ts';
import { openDatabase, sqlTimestamp, type AppDatabase } from '../../src/storage/database.ts';
import {
  agents,
  channelBindings,
  channelConnections,
  channelEvents,
  channelDeliveries,
  remoteSessions,
  sessionTurns,
} from '../../src/storage/schema.ts';

interface ChannelWorld {
  database: AppDatabase;
  channels: ReturnType<typeof createChannelsRepository>;
}

After<ChannelWorld>({ tags: '@channelStorage' }, function () {
  this.database?.close();
});

Given<ChannelWorld>('a database with enabled Telegram and Discord connections', function () {
  this.database = openDatabase(':memory:');
  const { db } = this.database;
  const now = sqlTimestamp();
  const timestamps = { inserted_at: now, updated_at: now };

  db.insert(agents)
    .values({ id: 1, name: 'Channel bot', ...timestamps })
    .run();

  for (const [id, provider, mode] of [
    [1, 'telegram', 'polling'],
    [2, 'discord', 'gateway'],
  ] as const) {
    db.insert(channelConnections)
      .values({
        id,
        provider,
        mode,
        agent_id: 1,
        label: provider,
        secret_ref: provider,
        enabled: true,
        state: 'connected',
        ...timestamps,
      })
      .run();

    db.insert(channelBindings)
      .values({
        id,
        connection_id: id,
        channel_key: '42',
        scope_key: '42',
        ...timestamps,
      })
      .run();

    const work = { id, connection_id: id, binding_id: id, connection_epoch: 1, ...timestamps };
    db.insert(channelEvents)
      .values({ ...work, event_key: 'incoming', payload: '{}' })
      .run();
    db.insert(channelDeliveries)
      .values({ ...work, source_key: 'outgoing', purpose: 'reply', destination: '{}' })
      .run();
  }
});

When<ChannelWorld>('the channel repository loads the saved connections', function () {
  this.channels = createChannelsRepository(this.database);
});

Then<ChannelWorld>('only the Telegram connection and its binding are available', function () {
  assert.deepEqual(
    this.channels.listConnections().map((row) => row.provider),
    ['telegram'],
  );
  assert.deepEqual(
    this.channels.listBindings().map((row) => row.connection_id),
    [1],
  );
  assert.equal(this.channels.getConnection(2), undefined);
  assert.equal(this.channels.getBinding(2), undefined);
  assert.deepEqual(
    this.channels.listEvents().map((row) => row.connection_id),
    [1],
  );
  assert.deepEqual(
    this.channels.listDeliveries().map((row) => row.connection_id),
    [1],
  );
});

Then<ChannelWorld>('the database retains the retired connection and binding', function () {
  const { db } = this.database;
  assert.equal(db.select().from(channelConnections).all().length, 2);
  assert.equal(db.select().from(channelBindings).all().length, 2);
});

Given<ChannelWorld>(
  "the Discord binding, event and delivery reference the bot's session and turn",
  function () {
    const { db } = this.database;
    const now = sqlTimestamp();
    const timestamps = { inserted_at: now, updated_at: now };
    const sessionId = 'legacy-session';
    const turnId = 'legacy-turn';

    db.insert(remoteSessions)
      .values({ id: sessionId, agent_id: 1, name: 'Chat', status: 'idle', ...timestamps })
      .run();
    db.insert(sessionTurns)
      .values({
        id: turnId,
        session_id: sessionId,
        source_key: 'channel:2',
        source_kind: 'channel',
        input: '{}',
        status: 'completed',
        ...timestamps,
      })
      .run();

    db.update(channelBindings)
      .set({ session_id: sessionId })
      .where(eq(channelBindings.id, 2))
      .run();
    db.update(channelEvents).set({ turn_id: turnId }).where(eq(channelEvents.id, 2)).run();
    db.update(channelDeliveries)
      .set({ source_key: `turn:${turnId}` })
      .where(eq(channelDeliveries.id, 2))
      .run();
  },
);

When<ChannelWorld>('the owner of both connections is deleted', function () {
  const deletion = createAgentDeletionRepository(this.database);
  const cancelled = deletion.cancelChannelWork(1);
  deletion.tombstone(1);
  assert.deepEqual(cancelled, { deliveryIds: [1], eventIds: [1] });
});

Then<ChannelWorld>(
  'only Telegram work is cancelled and Discord records stay unchanged',
  function () {
    const { db } = this.database;
    assert.deepEqual(
      db
        .select()
        .from(channelConnections)
        .orderBy(channelConnections.id)
        .all()
        .map((row) => [row.enabled, row.state]),
      [
        [false, 'disconnected'],
        [true, 'connected'],
      ],
    );
    assert.deepEqual(
      db
        .select()
        .from(channelBindings)
        .orderBy(channelBindings.id)
        .all()
        .map((row) => row.state),
      ['retired', 'active'],
    );
    assert.deepEqual(
      db
        .select()
        .from(channelEvents)
        .orderBy(channelEvents.id)
        .all()
        .map((row) => row.state),
      ['cancelled', 'pending'],
    );
    assert.deepEqual(
      db
        .select()
        .from(channelDeliveries)
        .orderBy(channelDeliveries.id)
        .all()
        .map((row) => row.state),
      ['cancelled', 'pending'],
    );
  },
);
