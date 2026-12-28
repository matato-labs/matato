import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import type { ResultOf, ScenarioWorld } from '../../support/channels/fixtures.ts';
import { eventually } from '../../support/eventually.ts';
import {
  connectIntegration,
  outgoingMessages,
  receiveMessage,
} from '../../support/channels/fixtures.ts';

const provider = 'telegram' as const;

async function aTelegramToolSendsDuplicateAndForgedRequests(this: ScenarioWorld) {
  const bed = this.channelBed;

  const connection = await connectIntegration(bed);
  const destination = {
    connection_id: connection.id,
    channel_key: '42',
    guild_key: '',
    thread_key: '',
  };
  const send = { destination, request_key: 'trip-update', text: 'An explicit update.' };
  const action = { action: 'send', request_key: 'progress', text: 'A progress update.' };
  bed.pi.configure({
    turns: [
      {
        text: 'The trip is planned.',
        requests: [
          { path: '/api/internal/channel-status' },
          { path: '/api/internal/message-destinations' },
          { path: '/api/internal/channel-actions', method: 'POST', json: action },
          { path: '/api/internal/channel-actions', method: 'POST', json: action },
          { path: '/api/internal/message-send', method: 'POST', json: send },
          { path: '/api/internal/message-send', method: 'POST', json: send },
          {
            path: '/api/internal/message-send',
            method: 'POST',
            json: { ...send, text: 'A conflicting update.' },
          },
          {
            path: '/api/internal/message-send',
            method: 'POST',
            json: {
              ...send,
              request_key: 'forbidden',
              destination: { ...destination, channel_key: '99' },
            },
          },
          {
            path: '/api/internal/channel-actions',
            method: 'POST',
            json: { action: 'delete_channel' },
          },
          {
            path: '/api/internal/channel-status',
            headers: { 'x-matato-session': 'another-session' },
          },
          {
            path: '/api/internal/message-destinations',
            headers: { authorization: 'Bearer forged' },
          },
        ],
      },
    ],
  });

  receiveMessage(bed);

  await eventually(
    async () =>
      expect(bed.pi.records().filter((record) => record.type === 'http')).toHaveLength(11),
    { timeout: 5000 },
  );
  const results = bed.pi.records().filter((record) => record.type === 'http');
  return { results, destination, bed };
}
When(
  'a Telegram tool sends duplicate and forged requests',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aTelegramToolSendsDuplicateAndForgedRequests.call(this);
  },
);

Then(
  'Telegram tools use the active Pi credential and route, deduplicate sends, and reject forged access',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aTelegramToolSendsDuplicateAndForgedRequests>) {
    const { results, destination, bed } = this.result;

    expect(results.map((record) => record.status)).toEqual([
      200, 200, 200, 200, 200, 200, 409, 422, 422, 403, 401,
    ]);
    expect(results[0].body).toMatchObject({ actions: ['status', 'send'], destination });
    expect(results[1].body).toMatchObject({ destinations: [{ ...destination, provider }] });
    expect(results[3].body).toEqual(results[2].body);
    expect(results[5].body).toEqual(results[4].body);
    await eventually(async () => expect(outgoingMessages(bed)).toHaveLength(3), { timeout: 5000 });
    expect(
      outgoingMessages(bed)
        .map((request) => request.body.text)
        .sort(),
    ).toEqual(['A progress update.', 'An explicit update.', 'The trip is planned.'].sort());
  },
);
