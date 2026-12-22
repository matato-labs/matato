import { chromium, type Page } from 'playwright';

import { createDecisionService } from '../src/domain/decisions/index.ts';
import { registerDecisions } from '../src/server/api/decisions.ts';
import { createSpeechService } from '../src/domain/speech/index.ts';
import { correctTranscript } from '../src/harness/correctTranscript.ts';
import { openaiDecisions, openaiSpeech } from '../src/providers/openai/index.ts';
import { registerErrors } from '../src/server/api/errors.ts';
import { registerSpeech } from '../src/server/api/speech.ts';
import { createHttpServer } from '../src/server/httpLifecycle.ts';
import { createConversation } from '../tests/support/conversation.ts';
import { createTestBed } from '../tests/support/testBed.ts';
import { translateSample } from './voiceTranslation.ts';

const phrases = [
  'Can you give me a short summary of the meeting notes and tell me what I should do next?',
  'What time does the last train leave?',
  'Please do not cancel my reservation.',
  '¿Puedes decirme a qué hora sale el tren para Madrid?',
  'Move the meeting from Tuesday to Thursday afternoon.',
];
const reply = 'I can help with that. Please share the details.';

// Keep the real speech gateway separate from the disposable bot and its environment.
async function gateway(key: string, origin: string, cleanup: AsyncDisposableStack) {
  const server = createHttpServer();
  const speech = createSpeechService({
    fetchSecret: () => key,
    provider: openaiSpeech,
    rewriteEnabled: process.env.MATATO_DICTATION_REWRITE === '1',
    correctTranscript: (text, signal) => correctTranscript(text, signal, 'pi'),
  });
  cleanup.defer(() => server.close());
  cleanup.defer(() => speech.close());
  server.app.use(async (c, next) => {
    if (c.req.header('origin') !== origin) return c.text('Unexpected benchmark origin', 403);
    await next();
  });
  registerErrors(server.app, () => console.error('Speech gateway error'));
  registerSpeech(server.app, speech);
  const decisions = createDecisionService({
    providers: [openaiDecisions],
    getProvider: () => openaiDecisions.info.id,
    setProvider: () => {},
    fetchSecret: () => key,
  });
  cleanup.defer(() => decisions.close());
  registerDecisions(server.app, decisions);
  return server.listen(0);
}

async function clip(key: string, text: string) {
  const audio = await openaiSpeech.speak(key, text, AbortSignal.timeout(30_000));
  return Buffer.from(await new Response(audio).arrayBuffer()).toString('base64');
}

// A fresh audio source drives the real browser capture graph. Never grant microphone permission.
async function microphone(page: Page) {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext({ sampleRate: 48_000 });
      const destination = context.createMediaStreamDestination();
      window.addEventListener('sample', async (event) => {
        const source = context.createBufferSource();
        const data = (event as CustomEvent<string>).detail;
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        source.buffer = await context.decodeAudioData(bytes.buffer);
        source.connect(destination);
        source.onended = () => window.dispatchEvent(new Event('sample-ended'));
        source.start(context.currentTime + 0.2);
      });
      return destination.stream;
    };
    const create = RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel = function (label, options) {
      const channel = create.call(this, label, options);
      channel.addEventListener('message', ({ data }) => {
        const event: { type: string; transcript?: string } = JSON.parse(data);
        if (event.type === 'response.output_audio_transcript.done')
          console.info('readback:', event.transcript);
      });
      return channel;
    };
  });
}

async function oneTime(page: Page, data: string) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Dictate').click();
  await button('Stop recording').waitFor();
  await page.evaluate(
    (audio) =>
      new Promise<void>((resolve) => {
        window.addEventListener('sample-ended', () => resolve(), { once: true });
        window.dispatchEvent(new CustomEvent('sample', { detail: audio }));
        setTimeout(() => resolve(), 12_000);
      }),
    data,
  );
  await button('Stop recording').click();
  await button('Dictate').waitFor();
  const draft = await page.getByRole('textbox', { name: 'Message' }).inputValue();
  if (!draft) throw new Error('Empty draft');
  console.info('Dictation matches:', words(draft) === words(phrases[0]));
  await button('Send').click();
  await button('Listen').waitFor();
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = async function () {
      await play.call(this);
      performance.mark('voice.listen.playing');
    };
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new Error('Unexpected microphone request'));
  });
  const start = performance.now();
  await button('Listen').click();
  await page.waitForFunction(() => performance.getEntriesByName('voice.listen.playing').length);
  console.info('Listen started in ms:', Math.round(performance.now() - start));
  await button('Listen').waitFor();
}

interface Sample {
  index: number;
  firstText: number;
  submit: number;
  output: number;
  afterSubmit: number;
  matches: boolean;
}

function words(text: string) {
  return text
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.join(' ');
}

async function speak(page: Page, data: string) {
  const submitted = page.waitForRequest(
    (req) => req.method() === 'PUT' && req.url().includes('/voice/'),
    { timeout: 72_000 },
  );
  await page.evaluate((audio) => {
    performance.clearMeasures();
    window.dispatchEvent(new CustomEvent('sample', { detail: audio }));
  }, data);
  const { message } = (await submitted).postDataJSON() as { message: string };
  await page.waitForFunction(
    () => performance.getEntriesByName('matato.voice.first-output').length,
  );
  return message;
}

async function interrupt(page: Page, clips: Array<string>) {
  await speak(page, clips[0]);
  const message = await speak(page, clips[1] ?? clips[0]);
  await page.getByRole('button', { name: 'Stop reply audio' }).click();
  await page.waitForFunction(
    () => performance.getEntriesByName('matato.voice.output-stop').length >= 2,
    undefined,
    { timeout: 3000 },
  );
  const stops = await page.evaluate(() =>
    performance
      .getEntriesByName('matato.voice.output-stop')
      .map((entry) => Math.round(entry.duration)),
  );
  console.info({
    speechStopMs: stops[0],
    buttonStopMs: stops[1],
    matches: words(message) === words(phrases[clips.length > 1 ? 1 : 0]),
  });
}

async function play(page: Page, data: string, index: number): Promise<Sample> {
  const message = await speak(page, data);
  await page.getByText('Listening', { exact: true }).waitFor();
  const timings = await page.evaluate(() => {
    const [firstText, submit, output] = ['first-text', 'submit', 'first-output'].map((name) => {
      const entries = performance.getEntriesByName(`matato.voice.${name}`);
      if (entries.length !== 1) throw new Error(`Expected one ${name}: got ${entries.length}`);
      return Math.round(entries[0].duration);
    });
    return { firstText, submit, output, afterSubmit: output - submit };
  });
  const result = { index, ...timings, matches: words(message) === words(phrases[index]) };
  console.info(JSON.stringify(result));
  return result;
}

function summarize(rows: Array<Sample>) {
  const quantiles = (key: 'firstText' | 'submit' | 'output' | 'afterSubmit') => {
    const values = rows.map((row) => row[key]).sort((a, b) => a - b);
    const middle = (values.length - 1) / 2;
    const median = (values[Math.floor(middle)] + values[Math.ceil(middle)]) / 2;
    return [median, values[Math.ceil(0.95 * values.length) - 1]];
  };
  console.info({
    n: rows.length,
    exact: rows.filter((s) => s.matches).length,
    medianAndP95Ms: {
      firstText: quantiles('firstText'),
      submit: quantiles('submit'),
      output: quantiles('output'),
      afterSubmit: quantiles('afterSubmit'),
    },
  });
}

async function runCall(page: Page, clips: Array<string>, count: number) {
  const samples: Array<Sample> = [];
  const start = performance.now();
  await page.getByRole('button', { name: 'Start voice call' }).click();
  try {
    await page.getByText('Listening', { exact: true }).waitFor();
    console.info('setup ms', Math.round(performance.now() - start));
    for (let i = 0; i < count; i++) {
      const index = i % clips.length;
      samples.push(await play(page, clips[index], index));
    }
    if (process.argv.includes('--interrupt')) await interrupt(page, clips);
    await page.getByRole('button', { name: 'End voice' }).click();
  } catch (error) {
    console.error(await page.getByRole('dialog').innerText({ timeout: 1000 }));
    throw error;
  }
  return samples;
}

function options() {
  const key = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  const count = Number(process.argv[2] ?? 5);
  if (!key || !Number.isInteger(count) || count < 1 || count > 30)
    throw new Error(
      'Provide OPENAI_API_KEY and 1–30 turns. Uses paid speech and optional Decisions.',
    );
  return { key, count };
}

async function main() {
  const { key, count } = options();
  await using cleanup = new AsyncDisposableStack();
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH ?? '/usr/bin/brave',
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  cleanup.defer(() => browser.close());
  if (process.argv.includes('--translate-only'))
    return await translateSample(browser, key, await clip(key, phrases[0]));

  const turns = Array.from({ length: count + 3 }, () => ({ text: reply }));
  const bed = await createTestBed({ turns });
  cleanup.defer(() => bed.close());
  if (process.argv.includes('--no-decisions')) {
    const response = await bed.request('/api/decisions/settings', {
      method: 'PUT',
      json: { provider: null },
    });
    if (!response.ok) throw new Error('Could not disable Decisions');
  }
  const speech = await gateway(key, bed.url, cleanup);
  const clips = [];
  for (const phrase of phrases.slice(0, count)) clips.push(await clip(key, phrase));
  const page = await browser.newPage();
  const { session } = await createConversation(bed);
  page.on('console', (m) => {
    if (m.text().startsWith('readback:')) console.info(m.text());
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (!/\/api\/(ui\/speech\/.+|decisions)$/.test(url.pathname)) return;
    console.info(
      url.pathname,
      response.status(),
      Math.round(response.request().timing().responseStart),
      'ms to headers',
    );
  });
  await microphone(page);
  await page.route(/\/api\/(ui\/speech\/.+|decisions)$/, async (route) => {
    const url = new URL(route.request().url());
    await route.continue({
      url: speech + url.pathname,
    });
  });
  await page.goto(`${bed.url}/sessions/${session.id}`);
  if (process.argv.includes('--one-time')) return await oneTime(page, clips[0]);
  const samples = await runCall(page, clips, count);
  summarize(samples);
}

await main();
