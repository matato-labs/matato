import { onTestFinished, vi } from 'vitest';

import { createDecisionService } from '../../../src/domain/decisions/index.ts';
import { registerDecisions } from '../../../src/server/api/decisions.ts';
import { registerErrors } from '../../../src/server/api/errors.ts';
import { openaiDecisions } from '../../../src/providers/openai/index.ts';
import { createHttpServer } from '../../../src/server/httpLifecycle.ts';
import { protectLocalServer } from '../../../src/server/security.ts';
import { expect, test } from '../../support/fixtures.ts';

const question = { question: 'Which is a fruit?', options: ['Bread', 'Apple'] };
const path = '/api/decisions';

function immediateDecisions() {
  return createDecisionService({
    providers: [{ info: openaiDecisions.info, choose: async () => 1 }],
    getProvider: () => 'openai',
    setProvider: vi.fn(),
    fetchSecret: () => 'stub',
  });
}

test('returns the original option even if the caller edits the list while waiting', async () => {
  const options = [...question.options];
  const pending = immediateDecisions().decide({ ...question, options });
  options[1] = 'Changed';
  expect(await pending).toEqual({ choice: 'Apple' });
});

test('rejects a provider result if the caller cancelled before delivery', async () => {
  const client = new AbortController();
  const pending = immediateDecisions().decide(question, client.signal);
  client.abort();
  await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
});

test('persists the selected provider independently of workspace defaults and requires a shared key', async ({
  bed,
}) => {
  const settings = path + '/settings';
  const initial = await bed.request(settings);
  expect(await initial.json()).toMatchObject({
    provider: 'openai',
    providers: [{ id: 'openai', keyName: 'OPENAI_API_KEY' }],
  });
  const missing = await bed.request(path, { method: 'POST', json: question });
  expect(missing.status).toBe(503);
  expect(await missing.text()).toContain('Settings → Decisions');
  const select = (provider: string | null) =>
    bed.request(settings, { method: 'PUT', json: { provider } });
  expect((await select('unsupported')).status).toBe(422);
  expect((await select(null)).status).toBe(204);
  await bed.request('/api/ui/settings', { method: 'PATCH', json: { timezone: 'UTC' } });
  expect(await (await bed.request(settings)).json()).toMatchObject({ provider: null });
  const disabled = await bed.request(path, { method: 'POST', json: question });
  expect(await disabled.text()).toContain('Select a provider');
  expect((await select('openai')).status).toBe(204);
});

test('uses the current Voice key, rejects invalid choices and never forwards provider errors', async () => {
  const client = globalThis.fetch;
  const provider = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('private upstream error'));
  const fetchSecret = vi.fn(() => 'voice-token');
  const decisions = createDecisionService({
    providers: [openaiDecisions],
    getProvider: () => 'openai',
    setProvider: vi.fn(),
    fetchSecret,
  });
  const server = createHttpServer();
  protectLocalServer(server.app);
  registerErrors(server.app, vi.fn());
  registerDecisions(server.app, decisions);
  onTestFinished(async () => {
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

  expect((await post({ ...question, options: ['A', ' A '] })).status).toBe(422);
  expect(fetchSecret).not.toHaveBeenCalled();
  const answer = (index: number) =>
    Response.json({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ index }) } }],
    });
  provider.mockResolvedValueOnce(answer(1)).mockResolvedValueOnce(answer(9));
  const result = await post();
  expect(result.headers.get('cache-control')).toBe('no-store');
  expect(await result.json()).toEqual({ choice: 'Apple' });
  expect(fetchSecret).toHaveBeenCalledWith('OPENAI_API_KEY');
  expect(provider.mock.calls[0]).toEqual([
    'https://api.openai.com/v1/chat/completions',
    expect.objectContaining({
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer voice-token', 'Content-Type': 'application/json' },
    }),
  ]);

  fetchSecret.mockReturnValue('replacement');
  expect((await post()).status).toBe(502);
  expect(provider.mock.calls[1][1]?.headers).toMatchObject({ Authorization: 'Bearer replacement' });
  const failure = await post();
  expect(failure.status).toBe(502);
  expect(await failure.text()).not.toContain('private');
});
