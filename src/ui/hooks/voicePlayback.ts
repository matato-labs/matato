import type { SessionView } from '../apiTypes.ts';
import { maxSpeechPcmBytes, speechPcmRate, speechPcmType } from '../../shared/speech.ts';
import { fetchSpeech } from './useSpeechPlayback.ts';
import { VoicePhrases } from './voicePhrases.ts';

const blockSamples = speechPcmRate / 10;
// Put the first 400 ms on the audio clock as one buffer before publishing "Speaking".
// A shorter reply plays as soon as the stream ends.
const openingSamples = 4 * blockSamples;

// Fetch one segment ahead, including while the opening is still being scheduled.
// Do not play a later segment (or surface its failure) before its predecessor.
async function* blocks(phrases: VoicePhrases, signal: AbortSignal) {
  async function prepare() {
    const phrase = await phrases.next();
    if (!phrase || signal.aborted) return;
    return fetchSpeech(phrase, signal, true);
  }

  const ahead = () => prepare().catch((error: Error) => error);
  let pending = ahead();
  let samples = openingSamples;
  for (;;) {
    const response = await pending;
    signal.throwIfAborted();
    if (!response) return;
    if (response instanceof Error) throw response;
    pending = ahead();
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

/** A reply can be interrupted independently of both capture and bot execution. */
export class VoiceReply {
  readonly abort = new AbortController();
  private toolObserved = false;
  final = false;
  private sources = new Set<AudioBufferSourceNode>();
  private advanced?: () => void;
  private next = 0;
  private voiced = false;
  private measuredOutput = false;
  private phrases = new VoicePhrases();
  private started?: Promise<void>;
  private early?: AbortController;
  private grace?: number;

  constructor(
    private context: AudioContext,
    private active: AbortSignal,
    private turn: { id: string; endedAt: number },
    private phase: (phase: 'speaking' | 'processing') => void,
  ) {}

  preview(view: SessionView, fail: (error: Error) => void) {
    this.toolObserved ||= Boolean(view.dialog || view.tool_running);
    if (this.final) return;
    if (this.toolObserved || view.status === 'retrying') return this.cancelPreview();

    const block = Object.values(view.partial?.blocks ?? {}).find((part) => part.type === 'text');
    if (view.status !== 'working' || !block) {
      // The completed receipt may arrive after the last partial disappears.
      // Keep playing scheduled audio, but don't admit more from that snapshot.
      this.clearGrace();
      this.phrases.pause();
      return;
    }
    this.previewText(view.partial?.turn_id, block.content, fail);
  }

  private previewText(id: string | undefined, text: string, fail: (error: Error) => void) {
    if (id !== this.turn.id || !this.phrases.preview(text)) return this.cancelPreview();
    if (this.started || this.grace !== undefined || !this.phrases.ready) return;

    // Give quick replies time to finish as a single clip.
    this.grace = window.setTimeout(() => {
      this.early = new AbortController();
      const { signal } = this.early;
      this.started = this.play(signal).catch((error: Error) => {
        if (!signal.aborted) fail(error);
      });
    }, 320);
  }

  private clearGrace() {
    window.clearTimeout(this.grace);
    this.grace = undefined;
  }

  // Invalidate provisional audio, never the receipt wait. After a revision
  // wait for the definitive reply instead of reading more speculative text.
  private cancelPreview() {
    this.clearGrace();
    if (!this.early) return;
    this.early.abort();
    this.early = undefined;
    this.phrases.close();
    this.phrases = new VoicePhrases();
    this.clear();
    this.phase('processing');
  }

  async finish(text: string) {
    this.final = true;
    this.clearGrace();
    const { signal } = this.abort;
    signal.throwIfAborted();
    if (!this.phrases.finish(text)) {
      this.cancelPreview();
      this.phrases.finish(text);
    }
    await (this.early ? this.started : this.play(signal));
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

  private async play(signal: AbortSignal) {
    for await (const pcm of blocks(this.phrases, signal)) {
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
      if (this.measuredOutput) continue;
      this.measuredOutput = true;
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
      // A streamed reply can wait for more text with no audio left to interrupt.
      if (!this.sources.size && this.voiced) {
        this.voiced = false;
        this.phase('processing');
      }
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
    this.clearGrace();
    this.phrases.close();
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
    this.measuredOutput = false;
  }
}
