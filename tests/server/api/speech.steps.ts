import { spawn } from 'node:child_process';
import { once } from 'node:events';

import { After, Before, Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';
import WebSocket, { WebSocketServer } from 'ws';

import { correctTranscript } from '../../../src/harness/correctTranscript.ts';
import { speak } from '../../../src/providers/openai/textToSpeech.ts';
import { startSpeech } from '../../support/speech.ts';

interface SpeechWorld {
  speech: Awaited<ReturnType<typeof startSpeech>>;
  cleanup: AsyncDisposableStack;
  response: Response;
  failure?: string;
  rewriteEnabled?: boolean;
  harness?: 'codex';
  command?: string;
  args?: Array<string>;
  url: string;
  headers: WebSocket.ClientOptions;
  request: string;
  connected: Promise<void>;
  closed: Promise<void>;
}

const text = '😀'.repeat(500);

function reply(socket: WebSocket, failure?: string) {
  const send = (type: string, fields = {}) => socket.send(JSON.stringify({ type, ...fields }));
  if (failure === 'no reply') return;
  if (failure === 'a disconnect') return socket.close();
  if (failure === 'a provider error') return send('error', { error: { message: 'private' } });
  sendSamples(socket, failure);
  if (failure !== 'a missing audio boundary') send('response.output_audio.done');
  const status = failure === 'an incomplete response' ? 'incomplete' : 'completed';
  send('response.done', { response: { status } });
}

function sendSamples(socket: WebSocket, failure?: string) {
  const audio = (delta: string) =>
    socket.send(JSON.stringify({ type: 'response.output_audio.delta', delta }));
  if (failure === 'invalid audio') audio('%%%');
  if (failure === 'too much audio') {
    const chunk = Buffer.alloc(512_000).toString('base64');
    for (let i = 0; i < 12; i++) audio(chunk);
  }
  if (failure !== 'no audio') {
    audio('AQI=');
    audio(failure === 'a partial sample' ? 'Aw==' : 'AwQ=');
  }
}

Before<SpeechWorld>('@dictationRewrite', function () {
  this.rewriteEnabled = true;
});

Given<SpeechWorld>('a speech gateway with a local Realtime speaker', async function () {
  this.cleanup = new AsyncDisposableStack();
  this.speech = await startSpeech((close) => this.cleanup.defer(close), this.rewriteEnabled);
  this.speech.correctTranscript.mockImplementation((text, signal) =>
    correctTranscript(text, signal, this.harness ?? 'pi', (command, args, options) => {
      this.command = command;
      this.args = args;
      return spawn(
        process.execPath,
        ['-e', mockHarness, command, this.failure ?? 'success'],
        options,
      );
    }),
  );
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  this.cleanup.defer(() => {
    for (const socket of server.clients) socket.terminate();
    server.close();
  });
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No local speaker port');
  this.connected = new Promise((resolve) => {
    server.on('connection', (socket) => {
      this.closed = new Promise((closed) => socket.once('close', () => closed()));
      socket.on('message', (data) => {
        this.request = data.toString();
        resolve();
        reply(socket, this.failure);
      });
    });
  });
  this.speech.speak.mockImplementation((key, input, signal) =>
    speak(key, input, signal, (url, options) => {
      this.url = url;
      this.headers = options;
      return new WebSocket(`ws://127.0.0.1:${address.port}`, options);
    }),
  );
});

After<SpeechWorld>('@oneTimeSpeech', async function () {
  await this.cleanup.disposeAsync();
});

Given<SpeechWorld>('the host has an OpenAI API key', function () {
  const previous = process.env.OPENAI_API_KEY;
  this.cleanup.defer(() => {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  });
  process.env.OPENAI_API_KEY = 'test-host-key';
});

Given<SpeechWorld>('Luna returns {string}', function (result: string) {
  this.failure = result;
});

Given<SpeechWorld>('Codex is selected for dictation', function () {
  this.harness = 'codex';
});

Given<SpeechWorld>('the workspace harness lookup fails during proofreading', function () {
  this.speech.correctTranscript.mockImplementationOnce(() => {
    throw new Error('Workspace settings unavailable');
  });
});

const mockHarness = `
  const [command, mode] = process.argv.slice(1);
  if ('OPENAI_API_KEY' in process.env) process.exit(1);
  const input = require('node:fs').readFileSync(0, 'utf8');
  if (input !== JSON.stringify({ transcript: 'Editable editable draft' })) process.exit(1);
  if (mode === 'error') process.exit(1);
  if (mode === 'timeout') setInterval(() => {}, 1000);
  else {
    const transcript = mode === 'empty' ? ' ' : 'Editable draft';
    const result = mode === 'extra fields' ? { transcript, error: 'failed' } : { transcript };
    const text = mode === 'refusal' ? 'Cannot correct' : JSON.stringify(result);
    if (command === 'codex') {
      console.log(JSON.stringify({ type: 'item.completed', item: { type: 'reasoning' } }));
      const item = { type: 'agent_message', text };
      if (mode === 'tool call') item.type = 'command_execution';
      console.log(JSON.stringify({ type: 'item.completed', item }));
      if (mode === 'duplicate answers') console.log(JSON.stringify({ type: 'item.completed', item }));
      console.log(JSON.stringify({ type: mode === 'incomplete' ? 'turn.failed' : 'turn.completed' }));
      process.exit(0);
    }
    const message = {
      role: 'assistant',
      provider: mode === 'wrong provider' ? 'openai' : 'openai-codex',
      model: mode === 'wrong model' ? 'other' : 'gpt-6-luna',
      stopReason: mode === 'incomplete' ? 'length' : 'stop',
      content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }],
    };
    if (mode === 'array text') message.content[1].text = [text];
    if (mode === 'tool call') message.content.push({ type: 'toolCall' });
    console.log(JSON.stringify({ type: 'message_end', message }));
  }
`;

When<SpeechWorld>('I dictate a single WebM recording', async function () {
  this.speech.provider.mockResolvedValueOnce(Response.json({ text: 'Editable editable draft' }));
  this.response = await this.speech.post('transcriptions', {
    body: new Blob([Uint8Array.of(0, 128, 255)], { type: 'audio/webm;codecs=opus' }),
  });
});

Then<SpeechWorld>(
  'the file transcription model receives the recording and returns editable text',
  async function () {
    expect(this.response.status).toBe(200);
    expect(this.response.headers.get('cache-control')).toBe('no-store');
    expect(await this.response.json()).toEqual({ text: 'Editable draft' });
    const request = new Request(...this.speech.provider.mock.calls[0]);
    expect(request.url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect(request.redirect).toBe('error');
    expect(request.headers.get('authorization')).toBe('Bearer saved-token');
    const form = await request.formData();
    expect(form.get('model')).toBe('gpt-transcribe');
    expect(form.get('response_format')).toBe('json');
    const file = form.get('file') as File;
    expect(file.name).toBe('recording.webm');
    expect(file.type).toBe('audio/webm');
    expect(await file.bytes()).toEqual(Uint8Array.of(0, 128, 255));
  },
);

Then<SpeechWorld>('Codex proofreads only the transcript with Luna thinking off', function () {
  expect(this.command).toBe('codex');
  expect(this.args).toEqual(
    expect.arrayContaining([
      'exec',
      '--json',
      '--ephemeral',
      '--ignore-user-config',
      '--skip-git-repo-check',
      'model_reasoning_effort="none"',
      'web_search="disabled"',
      'project_doc_max_bytes=0',
    ]),
  );
  expect(this.args?.at(-1)).toBe('-');
  expect(this.args).toContain('--dangerously-bypass-approvals-and-sandbox');
  expect(this.args?.join(' ')).toContain('--disable shell_tool');
  expect(this.args?.join(' ')).toContain('--model gpt-6-luna');
  expect(this.args?.join(' ')).not.toMatch(/saved-token|Editable editable draft/);
});

Then<SpeechWorld>('Pi proofreads only the transcript with Luna thinking off', function () {
  expect(this.command).toBe('pi');
  expect(this.speech.provider).toHaveBeenCalledTimes(1);
  expect(this.args).toEqual(
    expect.arrayContaining([
      '--no-session',
      '--approve',
      '--no-tools',
      '--no-extensions',
      '--no-context-files',
      '--no-mcp',
    ]),
  );
  expect(this.args?.join(' ')).toContain('--model openai-codex/gpt-6-luna --thinking off');
  expect(this.args?.join(' ')).not.toMatch(/saved-token|Editable editable draft/);
});

Then<SpeechWorld>(
  'Dictate returns the original transcript without invoking the harness',
  async function () {
    expect(this.response.status).toBe(200);
    expect(await this.response.json()).toEqual({ text: 'Editable editable draft' });
    expect(this.speech.correctTranscript).not.toHaveBeenCalled();
  },
);

Then<SpeechWorld>('the original transcript remains editable', async function () {
  expect(this.speech.provider).toHaveBeenCalledTimes(1);
  expect(this.speech.correctTranscript).toHaveBeenCalledTimes(1);
  expect(this.response.status).toBe(200);
  expect(await this.response.json()).toEqual({ text: 'Editable editable draft' });
});

When<SpeechWorld>('I dictate a silent recording', async function () {
  this.speech.provider.mockResolvedValueOnce(Response.json({ text: ' ' }));
  this.response = await this.speech.post('transcriptions', {
    body: new Blob(['silence'], { type: 'audio/webm' }),
  });
});

Then<SpeechWorld>('no transcript is sent for proofreading', async function () {
  expect(this.speech.provider).toHaveBeenCalledTimes(1);
  expect(this.args).toBeUndefined();
  expect(await this.response.json()).toEqual({ text: ' ' });
});

Then<SpeechWorld>('the speaker does not connect', function () {
  expect(this.speech.speak).not.toHaveBeenCalled();
});

Given(/^the speaker will send (.+)$/, function (this: SpeechWorld, failure: string) {
  this.failure = failure;
});

When<SpeechWorld>('I listen to a reply after replacing the saved token', async function () {
  this.speech.fetchSecret.mockReturnValue('replacement-token');
  this.response = await this.speech.playback(text);
});

Then<SpeechWorld>(
  'the speaker reads only that reply with the new token and no conversation history',
  function () {
    expect(this.url).toBe('wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini');
    expect(this.headers).toMatchObject({
      headers: { Authorization: 'Bearer replacement-token' },
      followRedirects: false,
    });
    expect(JSON.parse(this.request)).toEqual({
      type: 'response.create',
      response: {
        conversation: 'none',
        instructions: expect.stringContaining('verbatim'),
        output_modalities: ['audio'],
        audio: { output: { voice: 'marin', format: { type: 'audio/pcm', rate: 24000 } } },
        input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text }] }],
      },
    });
    expect(this.speech.provider).not.toHaveBeenCalled();
  },
);

Then<SpeechWorld>('the browser receives only the completed mono WAV file', async function () {
  expect(this.response.status).toBe(200);
  expect(this.response.headers.get('content-type')).toBe('audio/wav');
  expect(this.response.headers.get('cache-control')).toBe('no-store');
  const data = Buffer.from(await this.response.arrayBuffer());
  expect(data.toString('hex')).toBe(
    '524946462800000057415645666d74201000000001000100c05d000080bb000002001000646174610400000001020304',
  );
  await this.closed;
});

Then<SpeechWorld>('playback fails safely and closes the socket', async function () {
  expect(this.response.status).toBe(502);
  expect(await this.response.text()).not.toMatch(/private|replacement-token|😀/);
  expect(this.speech.diagnostics).not.toHaveBeenCalled();
  await this.closed;
});

When<SpeechWorld>('I stop listening before the first audio sample', async function () {
  const client = new AbortController();
  const response = this.speech.playback(text, client.signal);
  await this.connected;
  client.abort();
  await expect(response).rejects.toThrow();
});

Then<SpeechWorld>('the speaker disconnects without retrying', async function () {
  await this.closed;
  expect(this.speech.speak).toHaveBeenCalledTimes(1);
});

When<SpeechWorld>('I post to the retired speech route {string}', async function (path: string) {
  this.response = await this.speech.post(path, { body: 'audio' });
});

Then<SpeechWorld>(
  'the retired speech route rejects the request before reading a token',
  function () {
    expect(this.response.status).toBe(404);
    expect(this.speech.fetchSecret).not.toHaveBeenCalled();
  },
);
