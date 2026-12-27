import assert from 'node:assert/strict';
import {
  appendFileSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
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
  call: string;
};

const worker = `
const send = record => console.log(JSON.stringify(record));
const args = process.argv.slice(1);
const worker = args.includes('app-server') ? 'codex' : args.includes('--no-session') ? 'catalog' : 'session';
require('node:fs').writeFileSync(worker + '.json', JSON.stringify(args));
const threadId = 'local';
const turn = {id:'turn', status:'completed'};
let restored = false;
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const {id,method,params,type} = JSON.parse(line);
  const reply = result => send({id,result});
  if (method === 'thread/start')
    require('node:fs').writeFileSync('thread.json', JSON.stringify(params));
  if (type === 'get_available_models') return send({type:'response',id,command:type,success:true,data:{models:[{provider:'pi-test',id:'pi'}]}});
  if (type === 'get_state') return send({type:'response',id,command:type,success:true,data:{model:{provider:'pi-test',id:'active'}}});
  if (type === 'get_commands' || type === 'get_available_thinking_levels' || type === 'get_messages')
    return send({type:'response',id,command:type,success:true,data:{}});
  if (method === 'initialize') reply({});
  if (method === 'thread/start' && params.model === 'gpt-6.2-sol') reply({thread:{id:threadId},model:'test'});
  if (method === 'account/read') reply({account:{type:'chatgpt'}});
  if (method === 'thread/realtime/start') {
    require('node:assert/strict').deepEqual(params.transport,{type:'webrtc',sdp:'v=0\\r\\noffer'});
    if (params.threadId !== threadId || params.version !== 'v3' || params.outputModality !== 'audio') process.exit(1);
    reply({});
    const method='thread/realtime/transcript/done';
    send({method,params:{threadId:'unrelated',role:'assistant',text:'Wrong thread'}});
    send({method,params:{threadId,role:'user',text:'  Seven plus five?'}});
    send({method,params:{threadId,role:'assistant',text:' Twelve.'}});
    if (require('node:fs').existsSync('delegate')) {
      send({method:'turn/started',params:{threadId,turn:{id:''}}});
      send({method:'turn/started',params:{threadId,turn:{id:turn.id}}});
      const item = {id:'task',type:'agentMessage',text:'Task finished'};
      send({method:'item/completed',params:{threadId,turnId:turn.id,item}});
      send({method:'turn/completed',params:{threadId,turn}});
    }
    send({method:'thread/realtime/sdp',params:{threadId,sdp:'answer'}});
  }
  if (method === 'thread/realtime/stop') {
    reply({});
    send({method:'thread/realtime/closed',params:{threadId}});
  }
  if (method === 'thread/start' && params.model === 'test' && params.ephemeral) reply({thread:{id:threadId},model:'test'});
  if (method === 'model/list' && require('node:fs').existsSync('disconnect')) {
    reply({data:[]});
    return send({method:'thread/realtime/closed',params:{threadId}});
  }
  if (method === 'model/list') reply({data:[
    {model:'native',isDefault:true},
    {model:'test',supportedReasoningEfforts:[{reasoningEffort:'high'}]}
  ]});
  if (method === 'thread/inject_items') {
    require('node:fs').writeFileSync('injected.json', JSON.stringify(params.items));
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
  const uiDirectory = join(this.root, 'ui');
  mkdirSync(uiDirectory);
  writeFileSync(join(uiDirectory, 'index.html'), '<!doctype html>');

  await openWorkspace(this);
});

async function openWorkspace(world: Workspace) {
  const uiDirectory = join(world.root, 'ui');
  const selected = (): Harness => world.app.services.settings.get().harness;
  const pi = createHarness(selected, {
    workingDirectory: world.root,
    executable: process.execPath,
    executableArgs: ['-e', worker, '--'],
  });

  world.app = await startApplication({
    port: 0,
    dataDirectory: world.root,
    uiDirectory,
    startWorkers: false,
    pi,
  });
  world.app.services.sessions.start();
}

After<Workspace>({ tags: '@harnessWorkspace' }, async function () {
  await this.app?.close();
  if (this.root) rmSync(this.root, { recursive: true, force: true });
});

Then<Workspace>('Codex runs with full access and no approvals', function () {
  const args: Array<string> = JSON.parse(readFileSync(join(this.root, 'codex.json'), 'utf8'));
  assert.ok(args.includes('approval_policy="never"'));
  assert.ok(args.includes('sandbox_mode="danger-full-access"'));

  const thread: { sandbox: string; approvalPolicy: string } = JSON.parse(
    readFileSync(join(this.root, 'thread.json'), 'utf8'),
  );
  assert.equal(thread.sandbox, 'danger-full-access');
  assert.equal(thread.approvalPolicy, 'never');
});

Then<Workspace>('Pi trusts the workspace for the {word} worker', function (mode: string) {
  const args: Array<string> = JSON.parse(readFileSync(join(this.root, mode + '.json'), 'utf8'));
  assert.ok(args.includes('--approve'));
});

Then<Workspace>('previewing Codex models leaves Pi active', async function () {
  const { sessions } = this.app.services;
  assert.equal((await sessions.availableModels(undefined, 'codex'))[0].provider, 'codex');
  assert.equal((await sessions.availableModels())[0].provider, 'pi-test');
});

When<Workspace>('I start a conversation with the Codex workspace default', async function () {
  const { settings, agents, sessions } = this.app.services;
  settings.update({ harness: 'codex', model: 'codex/test' });
  this.id = (await sessions.createForAgent(agents.create({ name: 'Tester' }).id)).id;
  await sessions.open(this.id);
});

Then<Workspace>(
  'the bot catalog defaults to {string} and the Codex preview defaults to {string}',
  async function (bot: string, preview: string) {
    for (const [query, expected] of [
      ['', bot],
      ['?harness=codex', preview],
    ]) {
      const response = await fetch(new URL('/api/ui/models' + query, this.app.url));
      assert.equal(response.status, 200);
      const { models }: { models: Array<{ id: string; isDefault?: boolean }> } =
        await response.json();
      assert.deepEqual(
        models.filter((model) => model.isDefault).map((model) => model.id),
        [expected],
      );
    }
  },
);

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

Then<Workspace>(
  'requesting models reopens the conversation with only Pi models',
  async function () {
    const url = new URL('/api/ui/models', this.app.url);
    url.searchParams.set('session_id', this.id);

    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      models: [
        { provider: 'pi-test', id: 'active' },
        { provider: 'pi-test', id: 'pi' },
      ],
      thinking_levels: [],
    });
  },
);

const promptText = 'a'.repeat(30_000) + 'end of prompt';
const replyText = 'b'.repeat(30_000) + 'end of reply';

When<Workspace>(
  'I reopen a transcript with long messages and a discarded reply',
  async function () {
    const { sessions } = this.app.services;
    await sessions.stop(this.id);
    const path = sessions.snapshot(this.id).view.session_file;
    assert.ok(path);

    const content = [
      { type: 'text', text: promptText },
      { type: 'image', mimeType: 'image/png', data: 'AA==' },
    ];
    const entries = [
      { id: 'prompt', parentId: null, message: { role: 'user', content } },
      { id: 'other', parentId: 'prompt', message: { role: 'assistant', content: 'Discarded' } },
      { id: 'tool', parentId: 'prompt', message: { role: 'toolResult', content: 'Tool output' } },
      { id: 'reply', parentId: 'tool', message: { role: 'assistant', content: replyText } },
    ];

    for (const entry of entries)
      appendFileSync(path, JSON.stringify({ type: 'message', ...entry }) + '\n');
    await sessions.open(this.id);
  },
);

Then<Workspace>('Codex receives only the complete text from the active branch', function () {
  assert.deepEqual(JSON.parse(readFileSync(join(this.root, 'injected.json'), 'utf8')), [
    { type: 'message', role: 'user', content: [{ type: 'input_text', text: promptText }] },
    { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: replyText }] },
  ]);
});

Then<Workspace>('the reopened session still caps the displayed messages', function () {
  const { messages } = this.app.services.sessions.snapshot(this.id).view;
  assert.deepEqual(messages[0].content, [{ type: 'text', text: promptText.slice(0, 24_000) }]);
  assert.equal(messages.at(-1)?.content, replyText.slice(0, 24_000));
});

When<Workspace>('I connect a native voice call through Codex', async function () {
  const { sessions } = this.app.services;
  this.call = sessions.startCall(this.id);
  const url = new URL('/api/ui/sessions/' + this.call + '/native-voice', this.app.url);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sdp: 'v=0\r\noffer' }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { sdp: 'answer' });
});

Then<Workspace>('the call contains both spoken messages without a second prompt', function () {
  const { sessions } = this.app.services;
  assert.deepEqual(
    sessions.snapshot(this.call).view.messages.map(({ role, content }) => ({ role, content })),
    [
      { role: 'user', content: [{ type: 'text', text: 'Seven plus five?' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'Twelve.' }] },
    ],
  );
  assert.equal(sessions.turns(this.call).length, 0);
  assert.equal(sessions.snapshot(this.id).view.messages.length, 0);
});

Then<Workspace>('that call refuses a second connection and API voice prompts', async function () {
  const { sessions } = this.app.services;
  await assert.rejects(sessions.nativeVoice(this.call, 'offer'));
  assert.equal(
    sessions.submitVoicePrompt(this.call, crypto.randomUUID(), 'Repeated'),
    'Native voice already connected.',
  );
  await hangUp(this);
  const [recap] = sessions.turns(this.call);
  assert.equal(recap.source_kind, 'voice_summary');
  assert.match(recap.input.message, /user Seven plus five\?\nassistant Twelve\./);
  assert.match(String(sessions.snapshot(this.id).view.messages[0]?.content), /First reply/);
  await assert.rejects(sessions.nativeVoice(this.call, 'offer'));
});

When<Workspace>(
  'I create a Codex conversation without opening the written chat',
  async function () {
    const { settings, agents, sessions } = this.app.services;
    settings.update({ harness: 'codex', model: 'codex/test' });
    this.id = (
      await sessions.createForAgent(agents.create({ name: 'Caller' }).id, { start: false })
    ).id;
    assert.equal(sessions.get(this.id)?.session_file, null);
  },
);

When<Workspace>('Codex closes realtime while the browser is still connected', async function () {
  const { sessions } = this.app.services;
  const exited = new Promise<string>((resolve) => {
    const unsubscribe = sessions.subscribe(this.call, ({ update }) => {
      if (update.type !== 'exit') return;
      unsubscribe();
      resolve(update.error);
    });
  });
  writeFileSync(join(this.root, 'disconnect'), '');
  await sessions.command(this.call, { type: 'get_available_models' });
  assert.equal(await exited, 'Native voice disconnected');
});

When<Workspace>('I restart the workspace and hang up', async function () {
  await this.app.close();
  await openWorkspace(this);
  const { sessions } = this.app.services;
  await assert.rejects(sessions.nativeVoice(this.call, 'offer'), /Inactive call/);
  await hangUp(this);
});

async function hangUp({ app, id, call }: Workspace) {
  const { sessions } = app.services;
  const resync = new Promise<void>((resolve) => {
    const unsubscribe = sessions.subscribe(id, ({ update }) => {
      if (update.type !== 'resync') return;
      unsubscribe();
      resolve();
    });
  });
  sessions.endCall(call);
  await resync;
}

Then<Workspace>(
  'the written chat warns about the missing recap without replaying speech',
  function () {
    const { sessions } = this.app.services;
    assert.equal(sessions.turns(this.call).length, 0);
    assert.match(
      String(sessions.snapshot(this.id).view.messages[0]?.content),
      /Check any unfinished actions/,
    );
  },
);

Then<Workspace>('resetting the conversation removes the call note', async function () {
  const { sessions } = this.app.services;
  await sessions.resetForAgent(sessions.get(this.id)!.agent_id!);
  assert.deepEqual(sessions.snapshot(this.id).view.messages, []);
});

When<Workspace>('Codex announces an empty turn ID before a voice task', function () {
  writeFileSync(join(this.root, 'delegate'), '');
});

Then<Workspace>('the delegated task completes on the call thread', function () {
  const { sessions } = this.app.services;
  const { messages } = sessions.snapshot(this.call).view;
  assert.equal(messages.length, 3);
  assert.deepEqual(messages.at(-1)?.content, [{ type: 'text', text: 'Task finished' }]);
  assert.equal(messages.at(-1)?.stopReason, 'stop');
  assert.equal(sessions.turns(this.call).length, 0);
  assert.equal(sessions.snapshot(this.id).view.messages.length, 0);
  sessions.endCall(this.call);
});
