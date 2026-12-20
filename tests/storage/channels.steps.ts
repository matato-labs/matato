import { After, Given, Then, When } from '@cucumber/cucumber';
import assert from 'node:assert/strict';

import { createChannelsRepository } from '../../src/storage/channelsRepository.ts';
import { openDatabase, sqlTimestamp, type AppDatabase } from '../../src/storage/database.ts';
import { channelBindings, channelConnections } from '../../src/storage/schema.ts';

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

  for (const [id, provider, mode] of [
    [1, 'telegram', 'polling'],
    [2, 'discord', 'gateway'],
  ] as const) {
    db.insert(channelConnections)
      .values({
        id,
        provider,
        mode,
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
});

Then<ChannelWorld>('the database retains the retired connection and binding', function () {
  const { db } = this.database;
  assert.equal(db.select().from(channelConnections).all().length, 2);
  assert.equal(db.select().from(channelBindings).all().length, 2);
});
