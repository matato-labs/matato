import assert from 'node:assert/strict';

import { After, Given, Then, When } from '@cucumber/cucumber';

import { CodexClient } from '../../src/codex/client.ts';
import { CodexRuntime } from '../../src/codex/runtime.ts';
import type { Message, RpcResponse } from '../../src/domain/sessions/index.ts';
import { held, session } from '../support/browser/serviceFixture.ts';

const server = `
const threadId = 'local';
const send = record => console.log(JSON.stringify(record));
const notify = (method, fields) => send({ method, params: { threadId, ...fields } });
const error = label => ({ message: label + ' ' + process.env.MATATO_BRIDGE_TOKEN });
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);
  const reply = result => send({ id, result });
  if (method === 'initialize') reply({});
  if (method === 'thread/start') reply({ thread: { id: threadId }, model: 'test' });
  if (method === 'model/list') reply({ data: [{ id: 'alternate' }] });
  if (method === 'turn/interrupt' && params.turnId === 'active') {
    notify('turn/completed', { turn: { id: 'active', status: 'interrupted' } });
    reply({});
  }
  if (method !== 'turn/start') return;
  const name = params.input[0].text;
  if (name === 'timeout') return;
  if (name === 'exit') process.exit(1);
  if (name === 'reject') return send({ id, error: error('refused') });
  if (name === 'first') notify('error', { turnId: name, willRetry: false, error: error(name) });
  if (name === 'second') {
    notify('turn/completed', { turn: { id: 'first', status: 'completed' } });
    notify('turn/completed', { turn: { id: name, status: 'failed', error: error(name) } });
  }
  reply({ turn: { id: name } });
});`;

type World = {
  client: CodexClient;
  runtime: CodexRuntime;
  exited: Promise<Error>;
  answers: Array<Message>;
  settlements: number;
  response: RpcResponse;
};

Given<World>('a Codex runtime with a local app-server', async function () {
  const options = {
    executable: process.execPath,
    executableArgs: ['-e', server, '--'],
    workingDirectory: process.cwd(),
    commandTimeoutMs: 1000,
  };
  const exit = held<Error>();
  this.exited = exit.promise;
  this.answers = [];
  this.settlements = 0;
  this.client = new CodexClient(
    options,
    (method, params) => this.runtime.notify(method, params),
    exit.resolve,
    { MATATO_BRIDGE_TOKEN: 'test-bridge' },
  );
  this.runtime = new CodexRuntime(
    this.client,
    options,
    {
      session: session(),
      generation: 'generation',
      model: null,
      profile: null,
      thinkingLevel: 'low',
      onExit() {},
      onEvent: (event) => {
        if (event.type === 'agent_settled') this.settlements++;
        if (event.type === 'message_end' && event.message.role === 'assistant')
          this.answers.push(event.message);
      },
    },
    {
      append() {},
      close() {},
      flatMapMessages() {
        return [];
      },
    },
  );
  await this.runtime.request({ type: 'get_state' });
});

After<World>({ tags: '@codexRuntime' }, async function () {
  await this.client?.stop();
});

When<World>('I abort a Codex prompt immediately', async function () {
  await Promise.all([
    this.runtime.request({ type: 'prompt', message: 'active' }),
    this.runtime.request({ type: 'abort' }),
  ]);
});

Then<World>('Codex interrupts the requested turn', function () {
  assert.equal(this.settlements, 1);
  assert.equal(this.answers[0].stopReason, 'aborted');
});

When<World>(
  'Codex reports a terminal error and repeats its completion during the next start',
  async function () {
    for (const message of ['first', 'second'])
      await this.runtime.request({ type: 'prompt', message });
  },
);

Then<World>('each Codex turn settles with its own redacted diagnostic', function () {
  assert.equal(this.settlements, 2);
  assert.deepEqual(
    this.answers.map((answer) => answer.errorMessage),
    ['first [redacted]', 'second [redacted]'],
  );
});

When<World>('the Codex start request encounters {word}', async function (message: string) {
  await assert.rejects(
    this.runtime.request({ type: 'prompt', message }),
    message === 'timeout' ? /timed out/ : /Codex (closed|exited)/,
  );
});

Then<World>('the Codex worker exits without settling the turn', async function () {
  await this.exited;
  await assert.rejects(this.client.models());
  assert.equal(this.settlements, 0);
  assert.deepEqual(this.answers, []);
});

When<World>('Codex refuses a start request', async function () {
  this.response = await this.runtime.request({ type: 'prompt', message: 'reject' });
});

Then<World>('the Codex runtime returns a redacted rejection and remains usable', async function () {
  assert.equal(this.response.success, false);
  assert.equal(this.response.error, 'refused [redacted]');
  assert.equal(this.settlements, 1);
  assert.equal((await this.client.models())[0].id, 'alternate');
});

When<World>('I change the model before interrupting an active Codex turn', async function () {
  await this.runtime.request({ type: 'prompt', message: 'active' });
  const result = await this.runtime.request({
    type: 'set_model',
    provider: 'codex',
    modelId: 'alternate',
  });
  assert.equal(result.success, true);
  await this.runtime.request({ type: 'abort' });
});

Then<World>('the interrupted answer retains the original Codex model', function () {
  assert.equal(this.answers[0].model, 'test');
});

When<World>('I request a listed Codex model under a different provider', async function () {
  this.response = await this.runtime.request({
    type: 'set_model',
    provider: 'openai',
    modelId: 'alternate',
  });
});

Then<World>('Codex rejects the selection and keeps the original model', async function () {
  assert.equal(this.response.success, false);

  const state = await this.runtime.request({ type: 'get_state' });
  assert.equal(state.data?.model?.id, 'test');
});
