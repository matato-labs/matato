import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { After, Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { startSpeech } from '../../support/speech.ts';

interface SpeechWorld {
  speech: Awaited<ReturnType<typeof startSpeech>>;
  cleanup: AsyncDisposableStack;
  response: Response;
}

After<SpeechWorld>('@liveTranscription', async function () {
  await this.cleanup?.disposeAsync();
});

Given<SpeechWorld>('isolated Terra correction is available for live speech', async function () {
  this.cleanup = new AsyncDisposableStack();
  const path = process.env.PATH;
  const dir = await mkdtemp(join(tmpdir(), 'matato-correction-'));
  this.cleanup.defer(async () => {
    if (path === undefined) delete process.env.PATH;
    else process.env.PATH = path;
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
  process.env.PATH = dir + delimiter + path;
  this.speech = await startSpeech((close) => this.cleanup.defer(close));
});

When<SpeechWorld>('the speech provider transcribes {string}', async function (text: string) {
  this.speech.provider.mockResolvedValueOnce(Response.json({ text }));
  this.response = await this.speech.post('live-transcriptions', {
    body: new Blob(['speech'], { type: 'audio/wav' }),
  });
});

Then<SpeechWorld>('the live transcript is {string}', async function (text: string) {
  expect(await this.response.json()).toEqual({ text });
});

Then<SpeechWorld>('the speech provider received exactly {int} requests', function (count: number) {
  expect(this.speech.provider).toHaveBeenCalledTimes(count);
});
