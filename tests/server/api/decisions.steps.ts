import { After, Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import { fn, spyOn } from 'jest-mock';

import { createDecisionService } from '../../../src/domain/decisions/index.ts';
import { registerDecisions } from '../../../src/server/api/decisions.ts';
import { registerErrors } from '../../../src/server/api/errors.ts';
import { openaiDecisions } from '../../../src/providers/openai/index.ts';
import { createHttpServer } from '../../../src/server/httpLifecycle.ts';
import { protectLocalServer } from '../../../src/server/security.ts';
import type { BackendWorld } from './backend.steps.ts';

const question = { question: 'Which is a fruit?', options: ['Bread', 'Apple'] };
const path = '/api/decisions';

function immediateDecisions() {
  return createDecisionService({
    providers: [{ info: openaiDecisions.info, choose: async () => 1 }],
    getProvider: () => 'openai',
    setProvider: fn(),
    fetchSecret: () => 'stub',
  });
}

interface PendingWorld {
  options: Array<string>;
  client: AbortController;
  pending: ReturnType<ReturnType<typeof immediateDecisions>['decide']>;
}

Given<PendingWorld>('a choice between Bread and Apple', function () {
  this.options = [...question.options];
  this.client = new AbortController();
});

When<PendingWorld>('the caller changes Apple to Changed', function () {
  this.pending = immediateDecisions().decide({ ...question, options: this.options });
  this.options[1] = 'Changed';
});

Then<PendingWorld>('the decision still returns Apple', async function () {
  expect(await this.pending).toEqual({ choice: 'Apple' });
});

When<PendingWorld>('the caller cancels the decision', function () {
  this.pending = immediateDecisions().decide(question, this.client.signal);
  this.client.abort();
});

Then<PendingWorld>('the decision fails as cancelled', async function () {
  await expect(this.pending).rejects.toMatchObject({ code: 'cancelled' });
});

const settings = path + '/settings';

Given<BackendWorld>('OpenAI is selected without a shared key', async function () {
  const initial = await this.bed.request(settings);
  expect(await initial.json()).toMatchObject({
    provider: 'openai',
    providers: [{ id: 'openai', keyName: 'OPENAI_API_KEY' }],
  });
});

Then<BackendWorld>('a decision requires a key from Decisions settings', async function () {
  const missing = await this.bed.request(path, { method: 'POST', json: question });
  expect(missing.status).toBe(503);
  expect(await missing.text()).toContain('Settings → Decisions');
});

function select({ bed }: BackendWorld, provider: string | null) {
  return bed.request(settings, { method: 'PUT', json: { provider } });
}

When<BackendWorld>(
  'selecting decision provider {string} returns {int}',
  async function (provider: string, status: number) {
    expect((await select(this, provider)).status).toBe(status);
  },
);

When<BackendWorld>('I disable the decision provider', async function () {
  expect((await select(this, null)).status).toBe(204);
});

When<BackendWorld>('I set the workspace timezone to UTC', async function () {
  const response = await this.bed.request('/api/ui/settings', {
    method: 'PATCH',
    json: { timezone: 'UTC' },
  });
  expect(response.status).toBe(204);
});

Then<BackendWorld>('decisions still require a provider', async function () {
  expect(await this.bed.json(settings)).toMatchObject({ provider: null });
  const disabled = await this.bed.request(path, { method: 'POST', json: question });
  expect(await disabled.text()).toContain('Select a provider');
});

async function startApi(cleanup: AsyncDisposableStack) {
  const client = globalThis.fetch;
  const provider = spyOn(globalThis, 'fetch').mockRejectedValue(
    new Error('private upstream error'),
  );
  const fetchSecret = fn((_name: string) => 'voice-token');
  const decisions = createDecisionService({
    providers: [openaiDecisions],
    getProvider: () => 'openai',
    setProvider: fn(),
    fetchSecret,
  });
  const server = createHttpServer();
  protectLocalServer(server.app);
  registerErrors(server.app, fn());
  registerDecisions(server.app, decisions);
  cleanup.defer(async () => {
    provider.mockRestore();
    decisions.close();
    await server.close();
  });
  const url = (await server.listen(0)) + path;
  const post = (body = question) =>
    client(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  return { post, provider, fetchSecret };
}

interface ApiWorld {
  api: Awaited<ReturnType<typeof startApi>>;
  cleanup: AsyncDisposableStack;
  response: Response;
}

Given<ApiWorld>('the decision API uses a shared Voice key', async function () {
  this.cleanup = new AsyncDisposableStack();
  this.api = await startApi(this.cleanup);
});

After<ApiWorld>('@decisionApi', async function () {
  await this.cleanup.disposeAsync();
});

When<ApiWorld>('I submit duplicate options with different spacing', async function () {
  this.response = await this.api.post({ ...question, options: ['A', ' A '] });
});

Then<ApiWorld>('the API rejects them before reading the key', function () {
  expect(this.response.status).toBe(422);
  expect(this.api.fetchSecret).not.toHaveBeenCalled();
});

When<ApiWorld>('I replace the shared key', function () {
  this.api.fetchSecret.mockReturnValue('replacement');
});

When<ApiWorld>('the provider chooses option {int}', async function (index: number) {
  this.api.provider.mockResolvedValueOnce(
    Response.json({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ index }) } }],
    }),
  );
  this.response = await this.api.post();
});

Then<ApiWorld>('the API returns Apple without caching and uses the Voice key', async function () {
  expect(this.response.headers.get('cache-control')).toBe('no-store');
  expect(await this.response.json()).toEqual({ choice: 'Apple' });
  expect(this.api.fetchSecret).toHaveBeenCalledWith('OPENAI_API_KEY');
  expect(this.api.provider.mock.calls[0]).toEqual([
    'https://api.openai.com/v1/chat/completions',
    expect.objectContaining({
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer voice-token', 'Content-Type': 'application/json' },
    }),
  ]);
});

Then<ApiWorld>('the API rejects the choice after using the replacement key', function () {
  expect(this.response.status).toBe(502);
  expect(this.api.provider.mock.calls[1][1]?.headers).toMatchObject({
    Authorization: 'Bearer replacement',
  });
});

When<ApiWorld>('the provider fails with a private error', async function () {
  this.response = await this.api.post();
});

Then<ApiWorld>('the API hides the private error', async function () {
  expect(this.response.status).toBe(502);
  expect(await this.response.text()).not.toContain('private');
});
