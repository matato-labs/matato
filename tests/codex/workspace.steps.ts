import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { After, Given, Then, When } from '@cucumber/cucumber';

import { createHarness } from '../../src/harness/index.ts';
import { startApplication } from '../../src/server/bootstrap.ts';
import type { Harness } from '../../src/domain/settings/index.ts';

type Workspace = {
  root: string;
  app: Awaited<ReturnType<typeof startApplication>>;
  id: string;
};

const worker = `
const send = record => console.log(JSON.stringify(record));
const threadId = 'local';
const turn = {id:'turn', status:'completed'};
let restored = false;
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const {id,method,params,type} = JSON.parse(line);
  const reply = result => send({id,result});
  if (type === 'get_available_models') return send({type:'response',id,command:type,success:true,data:{models:[{provider:'pi-test',id:'pi'}]}});
  if (method === 'initialize') reply({});
  if (method === 'thread/start' && params.model === 'test' && params.ephemeral) reply({thread:{id:threadId},model:'test'});
  if (method === 'model/list') reply({data:[{model:'test',supportedReasoningEfforts:[{reasoningEffort:'high'}]}]});
  if (method === 'thread/inject_items') {
    restored = params.items.length === 2 && params.items[1].content[0].text === 'First reply';
    reply({});
  }
  if (method !== 'turn/start') return;
  if (params.effort !== 'high' || params.model !== 'test') process.exit(1);
  reply({turn});
  const item = {id:'answer',type:'agentMessage',text:restored ? 'Restored reply' : 'First reply'};
  send({method:'item/completed',params:{threadId,item}});
  send({method:'turn/completed',params:{threadId,turn}});
});`;

Given<Workspace>('a workspace with Pi and Codex workers', async function () {
  this.root = mkdtempSync(join(tmpdir(), 'harness-'));
  const selected = (): Harness => this.app.services.settings.get().harness;
  const pi = createHarness(selected, {
    workingDirectory: this.root,
    executable: process.execPath,
    executableArgs: ['-e', worker, '--'],
  });
  this.app = await startApplication({ port: 0, dataDirectory: this.root, pi });
});

After<Workspace>({ tags: '@harnessWorkspace' }, async function () {
  await this.app?.close();
  if (this.root) rmSync(this.root, { recursive: true, force: true });
});

Then<Workspace>('previewing Codex models leaves Pi active', async function () {
  const { sessions } = this.app.services;
  assert.equal((await sessions.availableModels(undefined, null, 'codex'))[0].provider, 'codex');
  assert.equal((await sessions.availableModels())[0].provider, 'pi-test');
});

When<Workspace>('I start a conversation with the Codex workspace default', async function () {
  const { settings, agents, sessions } = this.app.services;
  settings.update({ harness: 'codex', model: 'codex/test' });
  this.id = (await sessions.createForAgent(agents.create({ name: 'Tester' }).id)).id;
  await sessions.open(this.id);
});

When<Workspace>('I change the workspace default to Pi during that conversation', function () {
  this.app.services.settings.update({ harness: 'pi' });
});

async function reply({ app, id }: Workspace, expected: string) {
  const { sessions, subscribeCompletions } = app.services;
  let unsubscribe: () => void = () => {};
  const complete = new Promise<void>((resolve) => {
    unsubscribe = subscribeCompletions(() => resolve());
  });
  try {
    await sessions.submitWebPrompt(id, 'Hello', 'prompt');
    await complete;
    assert.deepEqual(sessions.snapshot(id).view.messages.at(-1)?.content, [
      { type: 'text', text: expected },
    ]);
  } finally {
    unsubscribe();
  }
}

Then<Workspace>('the live worker still completes a Codex turn', async function () {
  await reply(this, 'First reply');
});

Then<Workspace>('the stopped conversation retains the Codex reply', async function () {
  const { sessions } = this.app.services;
  await sessions.stop(this.id);
  assert.equal(sessions.snapshot(this.id).view.messages.length, 2);
});

Then<Workspace>('reopening with Codex restores the exchange to the new thread', async function () {
  this.app.services.settings.update({ harness: 'codex', model: 'codex/test' });
  await reply(this, 'Restored reply');
});
