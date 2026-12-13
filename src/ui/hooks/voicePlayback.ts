import { checkedPcm, speechPcmRate, speechPcmType } from '../../shared/speech.ts';
import { responseError } from '../apiRequest.ts';
import { speechChunks } from './speechChunks.ts';

const blockBytes = (speechPcmRate * 2) / 10;
const maxQueuedBlocks = 4;

/** The player copies each block into an AudioBuffer before requesting the next one. */
function* fillBlocks(buffer: Uint8Array, value: Uint8Array, offset: number) {
  for (let start = 0; start < value.length;) {
    const size = Math.min(buffer.length - offset, value.length - start);
    buffer.set(value.subarray(start, start + size), offset);
    start += size;
    offset += size;
    if (offset !== buffer.length) continue;
    yield buffer;
    offset = 0;
  }
  return offset;
}

async function* pcmBlocks(text: string, signal: AbortSignal) {
  const response = await fetch('/api/ui/speech/live-playback', {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    signal,
    headers: { Accept: speechPcmType, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) throw responseError(await response.text(), response.status);
  if (!response.body || response.headers.get('content-type') !== speechPcmType)
    throw new Error('Unsupported voice audio');

  const reader = checkedPcm(response.body, signal).getReader();
  const buffer = new Uint8Array(blockBytes);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      offset = yield* fillBlocks(buffer, value, offset);
    }
    if (offset) yield buffer.subarray(0, offset);
  } finally {
    void reader.cancel().catch(() => {});
  }
}

/** Measure when the browser reports that a sample reached its output device. */
export function watchVoiceOutput(
  context: AudioContext,
  time: number,
  signal: AbortSignal,
  reached: (at: number) => void,
) {
  const deadline = performance.now() + 2000;
  function check() {
    if (signal.aborted || context.state !== 'running' || performance.now() > deadline) return;
    const timestamp = context.getOutputTimestamp?.();
    if (
      timestamp?.contextTime !== undefined &&
      timestamp.performanceTime &&
      timestamp.contextTime >= time
    ) {
      reached(timestamp.performanceTime - (timestamp.contextTime - time) * 1000);
      return;
    }
    window.requestAnimationFrame(check);
  }
  check();
}

export class VoicePlayback {
  private readonly sources = new Set<AudioBufferSourceNode>();
  private advanced?: () => void;
  private next = 0;
  private voiced = false;

  constructor(
    private readonly context: AudioContext,
    private readonly signal: AbortSignal,
  ) {}

  async play(text: string, speaking: () => void, output: (at: number) => void) {
    for (const phrase of speechChunks(text)) await this.playPhrase(phrase, speaking, output);
    await this.drainTo(0);
  }

  private async playPhrase(phrase: string, speaking: () => void, output: (at: number) => void) {
    const { signal } = this;
    for await (const bytes of pcmBlocks(phrase, signal)) {
      await this.drainTo(maxQueuedBlocks - 1);
      signal.throwIfAborted();
      this.schedule(bytes, speaking, output);
    }
  }

  // A single producer waits for playback or cancellation, never a polling timer.
  private async drainTo(limit: number) {
    while (this.sources.size > limit)
      await new Promise<void>((resolve) => {
        this.advanced = resolve;
      });
  }

  private schedule(bytes: Uint8Array, speaking: () => void, output: (at: number) => void) {
    const audio = this.context.createBuffer(1, bytes.byteLength / 2, speechPcmRate);
    const data = audio.getChannelData(0);
    const pcm = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let nonSilent = -1;
    for (let i = 0; i < data.length; i++) {
      data[i] = pcm.getInt16(i * 2, true) / 32768;
      if (nonSilent === -1 && Math.abs(data[i]!) > 0.003) nonSilent = i;
    }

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
    if (!this.voiced && nonSilent >= 0) {
      this.voiced = true;
      speaking();
      watchVoiceOutput(this.context, start + nonSilent / speechPcmRate, this.signal, output);
    }
  }

  stop() {
    const at = this.context.currentTime;
    const hadAudio = this.voiced && this.sources.size > 0;
    for (const source of this.sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
    this.advanced?.();
    return hadAudio ? at : null;
  }
}
