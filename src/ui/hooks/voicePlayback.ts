import type { SessionView } from '../apiTypes.ts';
import { speakableText } from '../../shared/speakableText.ts';
import { maxSpeechPcmBytes, speechPcmRate, speechPcmType } from '../../shared/speech.ts';
import { fetchSpeech, speechChunks } from './useSpeechPlayback.ts';

const blockSamples = speechPcmRate / 10;
// Put the first 400 ms on the audio clock as one buffer before publishing "Speaking".
// A shorter reply plays as soon as the stream ends.
const openingSamples = 4 * blockSamples;

// Fetch one segment ahead, including while the opening is still being scheduled.
// Do not play a later segment (or surface its failure) before its predecessor.
async function* blocks(text: string, signal: AbortSignal, previous?: Promise<void>) {
  const phrases = speechChunks(text, true);
  function prepare() {
    const phrase = phrases.next();
    if (phrase.done) return;
    return fetchSpeech(phrase.value, signal, true).catch((error: Error) => error);
  }

  let pending = prepare();
  let samples = previous ? blockSamples : openingSamples;
  await previous;
  while (pending) {
    const response = await pending;
    signal.throwIfAborted();
    if (response instanceof Error) throw response;
    pending = prepare();
    yield* readPcm(response, samples);
    samples = blockSamples;
  }
}

/** Reassemble arbitrary network chunks, including samples split across reads. */
async function* readPcm(response: Response, samples: number) {
  if (!response.body || response.headers.get('content-type') !== speechPcmType)
    throw new Error('Unsupported voice audio');

  // A BYOB read spans network boundaries and rejects a partial Int16 at EOF.
  const reader = response.body.getReader({ mode: 'byob' });
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read(new Int16Array(samples), { min: samples });
    bytes += value?.byteLength ?? 0;
    if (!bytes || bytes > maxSpeechPcmBytes) throw new Error('Invalid voice audio size');
    if (value?.length) yield value;
    if (done) return;
    samples = blockSamples;
  }
}

function metric(name: string, start: number, end: number, toolObserved?: boolean) {
  if (end < start) return;
  const key = `matato.voice.${name}`;
  if (performance.getEntriesByName(key, 'measure').length >= 32) performance.clearMeasures(key);
  performance.measure(key, { start, end, detail: { toolObserved } });
}

// Only start early for a complete sentence of plain prose. Never parse an unfinished
// link, HTML element or code block as speech. Rich replies use the completed receipt.
function openingSentence(content: string) {
  const sentence = content.match(
    /^([\p{L}\p{N}][\p{L}\p{M}\p{N} ,’'“”"-]{1,158}[.!?。！？])(?=\s)/u,
  )?.[1];
  if (sentence && speakableText(sentence) === sentence) return sentence;
}

/** A reply can be interrupted independently of both capture and bot execution. */
export class VoiceReply {
  readonly abort = new AbortController();
  private toolObserved = false;
  final = false;
  private sources = new Set<AudioBufferSourceNode>();
  private advanced?: () => void;
  private next = 0;
  private voiced = false;
  private opening = '';
  private started?: Promise<void>;
  private early?: AbortController;
  private grace?: { timer: number; sentence: string };

  constructor(
    private context: AudioContext,
    private active: AbortSignal,
    private turn: { id: string; endedAt: number },
    private phase: (phase: 'speaking' | 'processing') => void,
  ) {}

  preview(view: SessionView, fail: (error: Error) => void) {
    this.toolObserved ||= Boolean(view.dialog || view.tool_running);
    if (this.final) return;
    if (this.toolObserved || view.status === 'retrying') return this.cancelOpening();

    this.previewBlock(view, fail);
  }

  private previewBlock(view: SessionView, fail: (error: Error) => void) {
    // Completion clears the blocks before the receipt arrives. Keep playing an
    // existing opening, but do not start a pending one from a stale snapshot.
    const block = Object.values(view.partial?.blocks ?? {}).find((part) => part.type === 'text');
    if (view.status !== 'working' || !block) {
      if (!this.started) this.cancelOpening();
      return;
    }
    if (view.partial?.turn_id !== this.turn.id) return this.cancelOpening();
    this.previewSentence(openingSentence(block.content), fail);
  }

  private previewSentence(sentence: string | undefined, fail: (error: Error) => void) {
    if (this.started) {
      if (sentence !== this.opening) this.cancelOpening();
      return;
    }
    if (this.grace?.sentence === sentence) return;
    this.cancelOpening();
    if (!sentence) return;
    // A quick answer sounds more natural as one clip than as a greeting and a restart.
    const timer = window.setTimeout(() => this.startOpening(sentence, fail), 320);
    this.grace = { timer, sentence };
  }

  private startOpening(sentence: string, fail: (error: Error) => void) {
    this.opening = sentence;
    this.early = new AbortController();
    const { signal } = this.early;
    this.started = this.play(sentence, signal).catch((error: Error) => {
      if (!signal.aborted) fail(error);
    });
  }

  // A changed answer, tool or approval invalidates the opening, not the receipt wait.
  private cancelOpening() {
    window.clearTimeout(this.grace?.timer);
    this.grace = undefined;
    if (!this.early) return;
    this.early.abort();
    this.early = undefined;
    this.opening = '';
    this.clear();
    this.phase('processing');
  }

  async finish(text: string) {
    this.final = true;
    window.clearTimeout(this.grace?.timer);
    if (!text.startsWith(this.opening)) this.cancelOpening();
    const { signal } = this.abort;
    signal.throwIfAborted();
    const rest = text.slice(this.opening.length).trim();
    await this.play(rest, signal, this.early ? this.started : undefined);
    while (this.sources.size) await this.wait();
  }

  private output(name: string, start: number, sample: number, signal: AbortSignal) {
    const { context } = this;
    const deadline = performance.now() + 2000;
    const check = () => {
      if (signal.aborted || performance.now() > deadline || context.state !== 'running') return;
      const stamp = context.getOutputTimestamp?.();
      if (!stamp?.performanceTime || stamp.contextTime == null || stamp.contextTime < sample)
        return window.requestAnimationFrame(check);
      const end = stamp.performanceTime - (stamp.contextTime - sample) * 1000;
      metric(name, start, end, this.toolObserved);
    };
    check();
  }

  private async play(text: string, signal: AbortSignal, previous?: Promise<void>) {
    for await (const pcm of blocks(text, signal, previous)) {
      if (this.sources.size >= 4 && !signal.aborted) await this.wait();
      signal.throwIfAborted();
      const audio = this.context.createBuffer(1, pcm.length, speechPcmRate);
      const data = audio.getChannelData(0);
      pcm.forEach((sample, index) => (data[index] = sample / 32768));
      const start = this.schedule(audio);
      if (this.voiced) continue;
      const first = data.findIndex((sample) => Math.abs(sample) > 0.003);
      if (first < 0) continue;
      this.voiced = true;
      this.phase('speaking');
      this.output('first-output', this.turn.endedAt, start + first / speechPcmRate, signal);
    }
  }

  private wait() {
    return new Promise<void>((resolve) => (this.advanced = resolve));
  }

  private schedule(audio: AudioBuffer) {
    const node = this.context.createBufferSource();
    node.buffer = audio;
    node.connect(this.context.destination);
    this.sources.add(node);
    node.onended = () => {
      node.disconnect();
      this.sources.delete(node);
      this.advanced?.();
    };
    // Add startup lead only on an empty timeline. A late but on-time block must
    // connect directly to the previous one, even with less than 25 ms left.
    const now = this.context.currentTime;
    const start = this.next > now ? this.next : now + 0.025;
    node.start(start);
    this.next = start + audio.duration;
    return start;
  }

  stop(at?: number) {
    window.clearTimeout(this.grace?.timer);
    this.abort.abort();
    this.early?.abort();
    this.clear(at);
  }

  private clear(at?: number) {
    const cut = this.context.currentTime;
    for (const source of this.sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    if (at != null && this.voiced && this.sources.size) {
      metric('source-stop', at, performance.now());
      this.output('output-stop', at, cut, this.active);
    }
    this.sources.clear();
    this.advanced?.();
    this.next = 0;
    this.voiced = false;
  }
}
