import { expect, onTestFinished, test, vi } from 'vitest';

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { correctTranscript } from '../../../src/pi/correctTranscript.ts';
import { createSpeechService } from '../../../src/domain/speech/index.ts';
import { registerErrors } from '../../../src/server/api/errors.ts';
import { registerSpeech } from '../../../src/server/api/speech.ts';
import { createHttpServer } from '../../../src/server/httpLifecycle.ts';
import { protectLocalServer } from '../../../src/server/security.ts';
import { openaiSpeech } from '../../../src/providers/openai/index.ts';
import { createChannelBed } from '../../support/channels/fixtures.ts';
import { expectDatabaseRedacted } from '../../support/security/storage.ts';

async function startSpeech() {
  const clientFetch = globalThis.fetch;
  const provider = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('Unexpected provider request'));
  const fetchSecret = vi.fn((name: string) => {
    if (name !== 'OPENAI_API_KEY') throw new Error('Unexpected credential');
    return 'saved-token';
  });
  const diagnostics = vi.fn();
  const speech = createSpeechService({ fetchSecret, provider: openaiSpeech, correctTranscript });
  const server = createHttpServer();
  protectLocalServer(server.app);
  registerErrors(server.app, diagnostics);
  registerSpeech(server.app, speech);
  onTestFinished(async () => {
    speech.close();
    provider.mockRestore();
    await server.close();
  });
  const url = `${await server.listen(0)}/api/ui/speech`;
  const post = (path: string, init: RequestInit) =>
    clientFetch(`${url}/${path}`, { ...init, method: 'POST' });
  const playback = (text: string, signal?: AbortSignal) =>
    post('playback', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });
  return { post, playback, speech, fetchSecret, provider, diagnostics };
}

async function installCorrectionPi() {
  const dir = await mkdtemp(join(tmpdir(), 'matato-correction-'));
  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });
  const script = `#!/usr/bin/env node
    const args = process.argv.slice(2);
    const option = (name) => args[args.indexOf(name) + 1];
    const required = ['--no-tools', '--no-session', '--no-extensions', '--no-mcp', '--no-context-files'];
    if (!required.every(flag => args.includes(flag))) process.exit(1);
    if (option('--model') !== 'openai-codex/gpt-6.1-terra' || option('--thinking') !== 'off') process.exit(1);
    const { transcript } = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    if (args.includes(transcript)) process.exit(1);
    if (transcript === 'stall') return setInterval(() => {}, 1000);
    const text = JSON.stringify({ transcript: transcript.replace('проверить', 'check') });
    const stopReason = transcript === 'incomplete' ? 'length' : 'stop';
    const message = { role: 'assistant', model: 'gpt-6.1-terra', stopReason, content: [{ type: 'text', text }] };
    console.log(JSON.stringify({ type: 'message_end', message }));
  `;
  await writeFile(join(dir, 'pi'), script, { mode: 0o700 });
  vi.stubEnv('PATH', dir + delimiter + process.env.PATH);
}

test('corrects live speech with isolated Terra and keeps the original on failure or timeout', async () => {
  await installCorrectionPi();
  const bed = await startSpeech();
  const live = async (text: string) => {
    bed.provider.mockResolvedValueOnce(Response.json({ text }));
    const response = await bed.post('live-transcriptions', {
      body: new Blob(['speech'], { type: 'audio/wav' }),
    });
    return response.json();
  };

  expect(await live('Can you проверить the build?')).toEqual({ text: 'Can you check the build?' });
  expect(await live('incomplete')).toEqual({ text: 'incomplete' });
  expect(await live('stall')).toEqual({ text: 'stall' });
  expect(await live('')).toEqual({ text: '' });
  expect(bed.provider).toHaveBeenCalledTimes(4);
});

test('transcribes recorder bytes and returns only WAV audio for the selected text directly from OpenAI', async () => {
  const bed = await startSpeech();
  const wav = Buffer.from(
    '524946462600000057415645666d74201000000001000100803e0000007d00000200100064617461020000000000',
    'hex',
  );
  bed.provider
    .mockResolvedValueOnce(Response.json({ text: 'Editable draft' }))
    .mockResolvedValueOnce(
      new Response(wav, {
        headers: { 'content-type': 'application/octet-stream', 'x-provider-secret': 'private' },
      }),
    );
  const transcript = await bed.post('transcriptions', {
    body: new Blob([Uint8Array.of(0, 128, 255)], { type: 'audio/webm;codecs=opus' }),
  });
  expect(transcript.status).toBe(200);
  expect(transcript.headers.get('cache-control')).toBe('no-store');
  expect(await transcript.json()).toEqual({ text: 'Editable draft' });

  bed.fetchSecret.mockReturnValue('replacement-token');
  const text = '😀'.repeat(500);
  const audio = await bed.playback(text);
  expect(audio.status).toBe(200);
  expect(audio.headers.get('content-type')).toBe('audio/wav');
  expect(audio.headers.get('cache-control')).toBe('no-store');
  expect(audio.headers.has('x-provider-secret')).toBe(false);
  expect(Buffer.from(await audio.arrayBuffer())).toEqual(wav);

  const requests = bed.provider.mock.calls.map(([url, init]) => new Request(url, init));
  expect(
    requests.map((request) => [
      request.url,
      request.headers.get('authorization'),
      request.redirect,
    ]),
  ).toEqual([
    ['https://api.openai.com/v1/audio/transcriptions', 'Bearer saved-token', 'error'],
    ['https://api.openai.com/v1/audio/speech', 'Bearer replacement-token', 'error'],
  ]);
  const form = await requests[0].formData();
  expect(form.get('model')).toBe('whisper-1');
  expect(form.get('response_format')).toBe('json');
  const file = form.get('file') as File;
  expect(file.name).toBe('recording.webm');
  expect(file.type).toBe('audio/webm');
  expect(await file.bytes()).toEqual(Uint8Array.of(0, 128, 255));
  expect(await requests[1].json()).toEqual({
    model: 'gpt-4o-mini-tts',
    voice: 'echo',
    speed: 1.1,
    input: text,
    response_format: 'wav',
  });
});

test('live playback forwards PCM before the provider finishes and cancels the rest on disconnect', async () => {
  const bed = await startSpeech();
  const cancel = vi.fn();
  const frame = Uint8Array.of(0x10, 0x20, 0x30, 0x40);
  const stream = new ReadableStream({ start: (output) => output.enqueue(frame), cancel });
  const headers = { 'content-type': 'audio/pcm', 'x-provider-secret': 'private' };
  bed.provider.mockResolvedValueOnce(new Response(stream, { headers }));

  const client = new AbortController();
  const signal = AbortSignal.any([client.signal, AbortSignal.timeout(3000)]);
  const body = new Blob(['{"text":"Read now."}'], { type: 'application/json' });
  const audio = await bed.post('live-playback', { body, signal });
  expect(audio.headers.get('content-type')).toBe('application/octet-stream');
  expect(audio.headers.get('cache-control')).toBe('no-store');
  expect(audio.headers.has('x-provider-secret')).toBe(false);
  expect(await audio.body!.getReader().read()).toEqual({ value: frame, done: false });
  const sent = await new Request(...bed.provider.mock.calls[0]).json();
  expect(sent).toMatchObject({
    voice: 'echo',
    speed: 1.1,
    response_format: 'pcm',
    input: 'Read now.',
  });
  client.abort();
  await expect.poll(() => cancel.mock.calls.length).toBe(1);
});

test('rejects disallowed speech input before reading credentials, including oversized chunked recordings', async () => {
  const bed = await startSpeech();
  const max = 10 * 1024 * 1024;
  const postRecording = (bytes: BlobPart, type: string, origin?: string) => {
    const request = {
      duplex: 'half',
      body: new Blob([bytes]).stream(),
      headers: { 'Content-Type': type, ...(origin && { Origin: origin }) },
    };
    return bed.post('transcriptions', request);
  };

  expect((await postRecording('audio', 'audio/webm', 'https://other.invalid')).status).toBe(403);
  expect((await postRecording('audio', 'application/octet-stream')).status).toBe(415);
  expect((await postRecording('', 'audio/webm')).status).toBe(422);
  expect((await postRecording(new Uint8Array(max + 1), 'audio/webm')).status).toBe(413);
  expect((await bed.playback(' \n ')).status).toBe(422);
  expect((await bed.playback('a'.repeat(2001))).status).toBe(422);
  expect((await bed.playback(`${'😀'.repeat(500)}a`)).status).toBe(422);
  const override = await bed.post('playback', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Speak', provider: 'openai' }),
  });
  expect(override.status).toBe(422);
  expect(bed.fetchSecret).not.toHaveBeenCalled();

  bed.provider.mockResolvedValue(Response.json({ text: 'Full recording' }));
  const largest = await postRecording(new Uint8Array(max), 'audio/webm');
  expect(largest.status).toBe(200);
  expect(await largest.json()).toEqual({ text: 'Full recording' });
  const form = await new Request(...bed.provider.mock.calls[0]).formData();
  expect((form.get('file') as File).size).toBe(max);
});

test('explains credential and provider failures without revealing private details', async () => {
  const bed = await startSpeech();
  bed.fetchSecret.mockImplementationOnce(() => {
    throw new Error('private credential store details');
  });
  const missing = await bed.playback('private reply');
  expect(missing.status).toBe(503);
  expect(await missing.json()).toEqual({
    error: expect.stringMatching(/^Set OPENAI_API_KEY.*credential store\.$/),
  });
  expect(bed.provider).not.toHaveBeenCalled();

  bed.provider.mockResolvedValueOnce(new Response('private provider details', { status: 401 }));
  const denied = await bed.playback('private reply');
  expect(denied.status).toBe(502);
  expect(await denied.json()).toEqual({
    error: 'OpenAI rejected the saved token. Replace it in Settings → Voice.',
  });

  bed.provider.mockRejectedValue(new Error('saved-token: private reply'));
  const failure = await bed.playback('private reply');
  expect(failure.status).toBe(502);
  expect(await failure.json()).toEqual({
    error: 'Speech provider unavailable. Try again or check Settings → Voice.',
  });
  expect(bed.diagnostics).not.toHaveBeenCalled();
});

test('rejects malformed or oversized transcripts without returning provider data', async () => {
  const bed = await startSpeech();
  for (const response of [
    Response.json({ text: 42 }),
    Response.json({ text: 'private'.repeat(10_000) }),
    new Response('{"text":"private"}', { headers: { 'content-type': 'text/plain' } }),
  ]) {
    bed.provider.mockResolvedValueOnce(response);
    const result = await bed.post('transcriptions', {
      body: new Blob(['speech'], { type: 'audio/wav' }),
    });
    expect(result.status).toBe(502);
    expect(await result.text()).not.toContain('private');
  }
});

test('rejects invalid WAV data and cancels oversized chunked audio', async () => {
  const bed = await startSpeech();
  const cancelled = vi.fn();
  const oversized = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(16 * 1024 * 1024 + 1));
    },
    cancel: cancelled,
  });
  const headers = { 'content-type': 'audio/wav' };
  bed.provider
    .mockResolvedValueOnce(new Response('not audio', { headers }))
    .mockResolvedValueOnce(new Response(oversized, { headers }));

  expect((await bed.playback('Malformed WAV')).status).toBe(502);
  expect((await bed.playback('Oversized audio')).status).toBe(502);
  expect(cancelled).toHaveBeenCalled();
});

test('both speech operations use the saved OpenAI token without provider setup', async () => {
  const bed = await createChannelBed({ environment: { OPENAI_API_KEY: 'environment-decoy' } });
  onTestFinished(bed.close);
  const playback = () =>
    bed.request('/api/ui/speech/playback', { method: 'POST', json: { text: 'Hello.' } });
  const transcribe = () =>
    bed.request('/api/ui/speech/transcriptions', {
      method: 'POST',
      body: new Blob(['recording'], { type: 'audio/webm' }),
    });
  for (const request of [playback, transcribe]) {
    const missing = await request();
    expect(missing.status).toBe(503);
    expect(await missing.json()).toEqual({ error: expect.stringContaining('OPENAI_API_KEY') });
  }

  const token = 'prior-openai-token';
  const saved = await bed.request('/api/ui/secrets/OPENAI_API_KEY', {
    method: 'PUT',
    json: { value: token },
  });
  expect(saved.status).toBe(204);
  await bed.restart();

  // Both operations now reach the gateway. The fixture blocks the external provider.
  expect((await playback()).status).toBe(502);
  expect((await transcribe()).status).toBe(502);
  expectDatabaseRedacted(bed, [token], expect);
  expect(bed.cli.stdout + bed.cli.stderr).not.toContain(token);
});

test('bounds simultaneous speech requests across both operations and cancels admitted work on shutdown', async () => {
  const bed = await startSpeech();
  bed.provider.mockReturnValue(new Promise<Response>(() => {}));
  const admitted = Array.from({ length: 4 }, () => bed.playback('A reply'));
  await expect.poll(() => bed.provider.mock.calls.length).toBe(4);

  const excess = await bed.post('transcriptions', {
    body: new Blob(['recording'], { type: 'audio/webm' }),
  });
  expect(excess.status).toBe(429);
  expect(bed.fetchSecret).toHaveBeenCalledTimes(4);

  bed.speech.close();
  const results = await Promise.all(admitted);
  expect(results.map((response) => response.status)).toEqual([408, 408, 408, 408]);
  expect(bed.provider.mock.calls.every(([, init]) => init?.signal?.aborted)).toBe(true);
  expect((await bed.playback('After shutdown')).status).toBe(408);
  expect(bed.provider).toHaveBeenCalledTimes(4);
});

test('cancels the upstream operation on disconnect and releases a stalled request at the speech deadline', async () => {
  const bed = await startSpeech();
  bed.provider.mockReturnValue(new Promise<Response>(() => {}));
  const client = new AbortController();
  const dropped = bed.playback('First reply', client.signal);
  await expect.poll(() => bed.provider.mock.calls.length).toBe(1);
  client.abort();
  await expect(dropped).rejects.toThrow();
  await expect.poll(() => bed.provider.mock.calls[0][1]?.signal?.aborted).toBe(true);

  const deadline = new AbortController();
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const timer = vi
    .spyOn(AbortSignal, 'timeout')
    .mockImplementation((ms) => (ms === 60_000 ? deadline.signal : timeout(ms)));
  onTestFinished(() => timer.mockRestore());
  const waiting = bed.playback('Second reply');
  await expect.poll(() => bed.provider.mock.calls.length).toBe(2);
  deadline.abort();
  const expired = await waiting;
  expect(expired.status).toBe(504);
  expect(await expired.json()).toEqual({ error: expect.stringMatching(/timed out/) });
  expect(bed.provider.mock.calls[1][1]?.signal?.aborted).toBe(true);
  expect(bed.diagnostics).not.toHaveBeenCalled();
});
