import { Then, When } from '@cucumber/cucumber';
import Database from 'better-sqlite3';
import { expect } from 'expect';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Snapshot } from '../../src/shared/apiTypes.ts';
import type { ResultOf, ScenarioWorld } from '../support/channels/fixtures.ts';
import {
  connectIntegration,
  conversationFor,
  outgoingMessages,
  receiveMessage,
} from '../support/channels/fixtures.ts';

async function aChannelRecoversLegacyPreparationRecords(this: ScenarioWorld) {
  const bed = this.channelBed;

  bed.pi.configure({ turns: [{ text: 'A completed reply.' }] });
  const connection = await connectIntegration(bed);
  receiveMessage(bed);
  await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(1), {
    timeout: 5000,
  });

  const data = join(bed.environment.HOME!, '.config', 'matato-dev');
  const database = new Database(join(data, 'matato.sqlite3'));
  const legacyInput = JSON.stringify({
    message: 'Legacy prepared text must not reach Pi.',
    images: [{ type: 'image', data: 'legacy', mimeType: 'image/png' }],
  });
  const artifacts = JSON.stringify({ 'retained.txt': true });
  const mediaDirectory = join(data, 'channelMedia');
  mkdirSync(mediaDirectory);
  const retainedFile = join(mediaDirectory, 'retained.txt');
  writeFileSync(retainedFile, 'Retained historical file.');
  return { database, connection, bed, legacyInput, artifacts, retainedFile };
}
When(
  'a channel recovers legacy preparation records',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aChannelRecoversLegacyPreparationRecords.call(this);
  },
);

Then(
  'recovery cancels legacy preparation, ignores prepared input, and preserves history and files',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aChannelRecoversLegacyPreparationRecords>) {
    const { database, connection, bed, legacyInput, artifacts, retainedFile } = this.result;

    try {
      const history = database.prepare<[number], { state: string; prepared_input: string }>(
        'SELECT * FROM channel_events WHERE connection_id = ? ORDER BY id LIMIT 1',
      );
      await bed.eventually(async () => expect(history.get(connection.id)?.state).toBe('completed'));
      await bed.cli.stop();
      database
        .prepare(
          'UPDATE channel_events SET prepared_input = ?, media_artifacts = ? WHERE connection_id = ?',
        )
        .run(legacyInput, artifacts, connection.id);
      const completed = history.get(connection.id);

      for (const state of ['preparing', 'media_failed', 'pending'])
        database
          .prepare(
            `INSERT INTO channel_events
         (connection_id, binding_id, event_key, connection_epoch, binding_epoch, payload,
          prepared_input, media_artifacts, state, turn_id, admission_session_id,
          interaction_ack_state, error, inserted_at, updated_at)
         SELECT connection_id, binding_id, event_key || ':' || ?, connection_epoch, binding_epoch,
          json_set(payload, '$.text', 'Fresh text only.'), prepared_input, media_artifacts,
          ?, NULL, NULL, NULL, NULL, inserted_at, updated_at
         FROM channel_events WHERE connection_id = ? ORDER BY id LIMIT 1`,
          )
          .run(state, state, connection.id);

      bed.pi.configure({ turns: [{ text: 'Text still works.' }] });
      await bed.restart();

      await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(2), {
        timeout: 5000,
      });
      expect(history.get(connection.id)).toEqual(completed);
      const rows = database
        .prepare<[number], { state: string; prepared_input: string; media_artifacts: string }>(
          'SELECT state, prepared_input, media_artifacts FROM channel_events WHERE connection_id = ? ORDER BY id',
        )
        .all(connection.id);
      expect(rows.map((row) => row.state)).toEqual([
        'completed',
        'cancelled',
        'cancelled',
        'completed',
      ]);
      for (const row of rows) {
        expect(row.prepared_input).toBe(legacyInput);
        expect(row.media_artifacts).toBe(artifacts);
      }
      const prompts = bed.pi.commands().filter((command) => command.type === 'prompt');
      expect(prompts).toHaveLength(2);
      expect(prompts[1]).toMatchObject({ message: expect.stringContaining('Fresh text only.') });
      expect(prompts[1]).not.toHaveProperty('images');
      expect(JSON.stringify(prompts)).not.toContain('Legacy prepared text');
      expect(readFileSync(retainedFile, 'utf8')).toBe('Retained historical file.');
    } finally {
      database.close();
    }
  },
);

async function aTelegramRouteReconnectsDuringDelivery(this: ScenarioWorld) {
  const bed = this.channelBed;

  bed.pi.configure({
    turns: [
      {
        hold: true,
        text: 'This stale reply must not be delivered.',
        events: [
          { type: 'extension_ui_request', id: 'confirm', method: 'confirm', title: 'Continue?' },
        ],
      },
      { text: 'This reply belongs to the new connection.' },
    ],
  });
  const connection = await connectIntegration(bed);
  const session = await conversationFor(bed, connection);
  const path = `/api/ui/sessions/${session.id}`;
  receiveMessage(bed);
  await bed.eventually(
    async () =>
      expect((await bed.json<Snapshot>(`${path}/snapshot`)).view.dialog).toMatchObject({
        id: 'confirm',
      }),
    {
      timeout: 5000,
    },
  );

  const disconnected = await bed.request(`/api/ui/connections/${connection.id}/disconnect`, {
    method: 'POST',
  });
  const resumed = await bed.request(`${path}/respond`, {
    method: 'POST',
    json: { type: 'extension_ui_response', id: 'confirm', confirmed: true },
  });

  expect(disconnected.status).toBe(204);
  expect(resumed.status).toBe(204);
  await bed.eventually(
    async () => expect((await bed.json<Snapshot>(`${path}/snapshot`)).view.status).toBe('settled'),
    {
      timeout: 5000,
    },
  );
  const reconnected = await connectIntegration(bed);
  expect(reconnected.id).toBe(connection.id);
  expect(reconnected.epoch).toBeGreaterThan(connection.epoch);
  receiveMessage(bed, { id: 2 });
  return { bed };
}
When(
  'a Telegram route reconnects during delivery',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aTelegramRouteReconnectsDuringDelivery.call(this);
  },
);

Then(
  'Telegram disconnect revokes an in-flight reply before the same route reconnects',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aTelegramRouteReconnectsDuringDelivery>) {
    const { bed } = this.result;

    await bed.eventually(async () => expect(outgoingMessages(bed)).toHaveLength(1), {
      timeout: 5000,
    });
    expect(outgoingMessages(bed)[0].body).toMatchObject({
      chat_id: '42',
      text: 'This reply belongs to the new connection.',
    });
    expect(bed.pi.commands().filter((command) => command.type === 'prompt')).toHaveLength(2);
  },
);
