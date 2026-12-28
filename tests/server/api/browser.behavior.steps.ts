import { Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import WebSocket from 'ws';
import type { BrowserState } from '../../../src/shared/browser.ts';
import type { ResultOf, ScenarioWorld } from '../../support/behavior.ts';
import { eventually } from '../../support/eventually.ts';
import { httpResults, snapshot, submitPrompt } from '../../support/bots/fixtures.ts';
import { createConversation } from '../../support/conversation.ts';
import { webSocketUpgrade } from '../../support/security/transport.ts';
import { configureBridge } from '../../support/webhooks/bridge.ts';

const path = '/api/internal/browser/tools';
const call = { name: 'browser_snapshot', arguments: {} };

async function aBrowserToolReceivesForgedScopeAndPayloads(this: ScenarioWorld) {
  const { bed } = this;

  const { session } = await createConversation(bed);
  configureBridge(bed, {
    [session.id]: [
      { path, method: 'POST', json: call, headers: { authorization: 'Bearer forged' } },
      { path, method: 'POST', json: call, headers: { 'x-matato-session': 'other' } },
      { path, method: 'POST', json: { ...call, generation: 'forged' } },
      { path, method: 'POST', json: { name: call.name } },
      { path: `${path}?generation=forged`, method: 'POST', json: call },
      { path, method: 'GET' },
    ],
  });

  await submitPrompt(bed, session.id, 'Check browser tool access.');
  await eventually(async () => expect(httpResults(bed, session.id)).toHaveLength(6));
  const results = httpResults(bed, session.id);

  expect(results.map((result) => result.status)).toEqual([401, 403, 422, 422, 422, 404]);
  const metadata = await bed.json<BrowserState>(`/api/ui/sessions/${session.id}/browser`);
  return { metadata, session, bed };
}
When(
  'a browser tool receives forged scope and payloads',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aBrowserToolReceivesForgedScopeAndPayloads.call(this);
  },
);

Then(
  'browser tools reject forged scope and invalid payloads without launching a browser',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aBrowserToolReceivesForgedScopeAndPayloads>) {
    const { metadata, session, bed } = this.result;

    expect(metadata).toMatchObject({
      sessionId: session.id,
      status: 'not-started',
      tabs: [],
      generation: expect.any(String),
    });
    expect((await bed.request(path, { method: 'POST', json: call })).status).toBe(401);
  },
);

async function aViewerAttemptsBrowserAdmissionWithDifferentCredentials(this: ScenarioWorld) {
  const { bed } = this;

  const { session } = await createConversation(bed);
  const browserPath = `/api/ui/sessions/${session.id}/browser`;
  expect(await bed.json<BrowserState>(browserPath)).toMatchObject({
    status: 'not-started',
    tabs: [],
  });
  expect((await bed.request(`${browserPath}/admission`, { method: 'POST', json: {} })).status).toBe(
    409,
  );
  expect(
    (
      await bed.request(`${browserPath}/admission`, {
        method: 'POST',
        json: { sessionId: session.id },
      })
    ).status,
  ).toBe(422);
  expect(await webSocketUpgrade(`${bed.url}${browserPath}/view`)).toMatchObject({ status: 403 });
  expect(await webSocketUpgrade(`${bed.url}${browserPath}/view`, { Origin: 'null' })).toMatchObject(
    { status: 403 },
  );
  expect(
    await webSocketUpgrade(`${bed.url}${browserPath}/view?token=forged`, { Origin: bed.url }),
  ).toMatchObject({ status: 422 });

  const url = new URL(`${browserPath}/view`, bed.url);
  url.protocol = 'ws:';
  const socket = new WebSocket(url, { origin: bed.url });
  const closed = new Promise<number>((resolve, reject) => {
    socket.on('error', reject);
    socket.on('close', resolve);
  });
  socket.on('open', () => socket.send(JSON.stringify({ type: 'visible', visible: true })));
  return { closed, bed, browserPath };
}
When(
  'a viewer attempts browser admission with different credentials',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await aViewerAttemptsBrowserAdmissionWithDifferentCredentials.call(this);
  },
);

Then(
  'viewers cannot start browsers, require exact Origin, and admit only a first-message capability',
  { timeout: 45000 },
  async function (this: ResultOf<typeof aViewerAttemptsBrowserAdmissionWithDifferentCredentials>) {
    const { closed, bed, browserPath } = this.result;

    expect(await closed).toBe(1008);
    expect(await bed.json<BrowserState>(browserPath)).toMatchObject({
      status: 'not-started',
      tabs: [],
    });
  },
);

async function endABrowserSessionAndStopItsRuntime(this: ScenarioWorld) {
  const { bed } = this;

  bed.pi.configure({ turns: [{ text: 'Ready.' }] });
  const { session } = await createConversation(bed);
  await submitPrompt(bed, session.id);
  await eventually(async () =>
    expect((await snapshot(bed, session.id)).view.status).toBe('settled'),
  );
  const browserPath = `/api/ui/sessions/${session.id}/browser`;
  const before = await bed.json<BrowserState>(browserPath);
  expect(before.generation).toEqual(expect.any(String));

  const scope = { generation: before.generation, browserId: before.browserId };
  for (const forged of [
    { ...scope, generation: 'stale' },
    { ...scope, browserId: 'stale' },
  ]) {
    expect((await bed.request(`${browserPath}/end`, { method: 'POST', json: forged })).status).toBe(
      409,
    );
    expect(await bed.json<BrowserState>(browserPath)).toEqual(before);
  }
  expect((await bed.request(`${browserPath}/end`, { method: 'POST', json: scope })).status).toBe(
    204,
  );
  expect(await bed.json<BrowserState>(browserPath)).toMatchObject({
    generation: before.generation,
    status: 'ended',
  });
  expect((await bed.request(`${browserPath}/admission`, { method: 'POST', json: {} })).status).toBe(
    409,
  );
  await submitPrompt(bed, session.id);
  const after = await bed.json<BrowserState>(browserPath);
  return { after, before, bed, browserPath, scope, session };
}
When(
  'I end a browser session and stop its runtime',
  { timeout: 45000 },
  async function (this: ScenarioWorld) {
    this.result = await endABrowserSessionAndStopItsRuntime.call(this);
  },
);

Then(
  'scoped end rejects stale browser identities and both end and runtime stop revoke ownership',
  { timeout: 45000 },
  async function (this: ResultOf<typeof endABrowserSessionAndStopItsRuntime>) {
    const { after, before, bed, browserPath, scope, session } = this.result;

    expect(after.generation).not.toBe(before.generation);
    expect(after.status).toBe('not-started');
    expect((await bed.request(`${browserPath}/end`, { method: 'POST', json: scope })).status).toBe(
      409,
    );
    expect(await bed.json<BrowserState>(browserPath)).toEqual(after);
    expect(
      (await bed.request(`/api/ui/sessions/${session.id}/stop`, { method: 'POST' })).status,
    ).toBe(204);
    expect(await bed.json<BrowserState>(browserPath)).toMatchObject({
      generation: after.generation,
      status: 'ended',
    });
  },
);
