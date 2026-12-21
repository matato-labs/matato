import assert from 'node:assert/strict';
import { once, EventEmitter } from 'node:events';

import { After, Given, Then, When } from '@cucumber/cucumber';

import { CodexClient, type JsonObject } from '../../src/codex/client.ts';
import type { Model } from '../../src/domain/sessions/index.ts';

// A real stdio child; no Codex account or CLI required.
const server = `
const send = record => console.log(JSON.stringify(record));
let initialized = false;
let first;
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const { method, params, id, error } = JSON.parse(line);
  if (method === 'initialize') {
    if (!params.clientInfo.name || !process.argv.includes('app-server')) process.exit(2);
    return send({ id, result: {} });
  }
  if (method === 'initialized') {
    initialized = true;
    return send({ method: 'ready', params: {
      safe: !process.env.API_TOKEN && !process.env.MATATO_SECRETS_KEY,
      bridge: process.env.MATATO_BRIDGE_TOKEN === 'test-bridge',
    }});
  }
  if (!initialized) process.exit(3);
  if (method === 'model/list') {
    if (params.cursor === 'next') return send({ id, result: { data: [{ id: 'second' }] } });
    return send({ id, result: { nextCursor: 'next', data: [
      { id: 'first', displayName: 'First', inputModalities: ['text', 'image'], supportedReasoningEfforts: [{}] },
      { id: 'hidden', hidden: true },
    ] }});
  }
  if (method === 'first') first = id;
  if (method === 'second') {
    send({ id: first, method: 'item/commandExecution/requestApproval', params: {} });
    send({ id, result: { value: 'second' } });
  }
  if (error && id === first) send({ id, result: { value: 'refused' } });
  if (method === 'hold') send({ method: 'holding', params: {} });
  if (method === 'exit') process.exit(1);
  if (method === 'fail') send({ id, error: { code: -1, message: 'Rejected ' + process.env.MATATO_BRIDGE_TOKEN } });
});
`;

type TransportWorld = {
  client: CodexClient;
  events: EventEmitter;
  ready: JsonObject;
  models: Array<Model>;
  results: Array<JsonObject>;
  failures: Array<Error>;
  rejected: Promise<void>;
};

Given('a Codex transport with a local app-server', function (this: TransportWorld) {
  this.events = new EventEmitter();
  this.failures = [];
  this.client = new CodexClient(
    {
      executable: process.execPath,
      executableArgs: ['-e', server, '--'],
      workingDirectory: process.cwd(),
      environment: { API_TOKEN: 'private', MATATO_SECRETS_KEY: 'private' },
      commandTimeoutMs: 2000,
    },
    (method, params) => {
      if (method === 'ready') this.ready = params;
      this.events.emit(method);
    },
    (error) => {
      this.failures.push(error);
      this.events.emit('exited');
    },
    { MATATO_BRIDGE_TOKEN: 'test-bridge' },
  );
});

After({ tags: '@codexTransport' }, async function (this: TransportWorld) {
  await this.client?.stop();
});

When('I discover the Codex model catalog', async function (this: TransportWorld) {
  this.models = await this.client.models();
});

Then('the catalog contains both visible models with bare IDs', function (this: TransportWorld) {
  assert.deepEqual(this.models, [
    { provider: 'codex', id: 'first', name: 'First', input: ['text', 'image'], reasoning: true },
    { provider: 'codex', id: 'second' },
  ]);
});

Then(
  'the initialized server receives only the intended bridge credential',
  function (this: TransportWorld) {
    assert.deepEqual(this.ready, { safe: true, bridge: true });
  },
);

When(
  'the server requests approval and answers two calls in reverse order',
  async function (this: TransportWorld) {
    this.results = await Promise.all(
      ['first', 'second'].map((method) => this.client.request(method, {})),
    );
  },
);

Then(
  'the client refuses approval and returns each result to its caller',
  function (this: TransportWorld) {
    assert.deepEqual(this.results, [{ value: 'refused' }, { value: 'second' }]);
  },
);

When('I stop the Codex transport with a request in flight', async function (this: TransportWorld) {
  this.rejected = assert.rejects(this.client.request('hold', {}), /stopped/);
  await once(this.events, 'holding');
  await this.client.stop();
});

Then('pending and later Codex requests fail without replay', async function (this: TransportWorld) {
  await this.rejected;
  await assert.rejects(this.client.models(), /stopped/);
  assert.deepEqual(this.failures, []);
});

When('the app-server exits during a Codex request', async function (this: TransportWorld) {
  this.rejected = assert.rejects(this.client.request('exit', {}), /Codex (closed|exited)/);
  await once(this.events, 'exited');
});

Then(
  'the Codex transport reports one failure and rejects outstanding calls',
  async function (this: TransportWorld) {
    await this.rejected;
    assert.equal(this.failures.length, 1);
  },
);

When(
  'the Codex server returns an error containing the bridge credential',
  function (this: TransportWorld) {
    this.rejected = assert.rejects(this.client.request('fail', {}), {
      message: 'Rejected [redacted]',
    });
  },
);

Then('the Codex request fails with the credential redacted', async function (this: TransportWorld) {
  await this.rejected;
});
