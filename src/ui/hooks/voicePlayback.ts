import { maxSpeechPcmBytes, speechPcmRate, speechPcmType } from '../../shared/speech.ts';
import { fetchSpeech, speechChunks } from './useSpeechPlayback.ts';

/** Reassemble arbitrary network chunks, including samples split across reads. */
async function* blocks(text: string, signal: AbortSignal) {
  for (const phrase of speechChunks(text)) yield* readPcm(phrase, signal);
}

async function* readPcm(text: string, signal: AbortSignal) {
  const response = await fetchSpeech(text, signal, true);
  if (!response.body || response.headers.get('content-type') !== speechPcmType)
    throw new Error('Unsupported voice audio');

  // A BYOB read spans network boundaries and rejects a partial Int16 at EOF.
  const reader = response.body.getReader({ mode: 'byob' });
  const samples = speechPcmRate / 10;
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read(new Int16Array(samples), { min: samples });
    bytes += value?.byteLength ?? 0;
    if (!bytes || bytes > maxSpeechPcmBytes) throw new Error('Invalid voice audio size');
    if (value?.length) yield value;
    if (done) return;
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
  toolObserved = false;
  playing = false;
  private sources = new Set<AudioBufferSourceNode>();
  private advanced?: () => void;
  private next = 0;
  private voiced = false;

  constructor(
    private context: AudioContext,
    private active: AbortSignal,
  ) {}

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

  async play(text: string, endedAt: number, speaking: () => void) {
    this.playing = true;
    const { signal } = this.abort;
    for await (const pcm of blocks(text, signal)) {
      if (this.sources.size >= 4) await this.wait();
      signal.throwIfAborted();
      const audio = this.context.createBuffer(1, pcm.length, speechPcmRate);
      const data = audio.getChannelData(0);
      pcm.forEach((sample, index) => (data[index] = sample / 32768));
      const start = this.schedule(audio);
      if (this.voiced) continue;
      const first = data.findIndex((sample) => Math.abs(sample) > 0.003);
      if (first < 0) continue;
      this.voiced = true;
      speaking();
      this.output('first-output', endedAt, start + first / speechPcmRate, signal);
    }
    while (this.sources.size) await this.wait();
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
    const start = Math.max(this.next, this.context.currentTime + 0.025);
    node.start(start);
    this.next = start + audio.duration;
    return start;
  }

  stop(at?: number) {
    this.abort.abort();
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
  }
}
