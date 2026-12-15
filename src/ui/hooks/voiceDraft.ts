import { maxRecordingBytes, voiceLimit } from '../../shared/speech.ts';
import { transcribe } from './useDictation.ts';

export class VoiceLimitError extends Error {
  constructor() {
    super('Message not sent. Try a shorter voice message.');
  }
}

export const maxTurnPause = 2000;
const unfinished =
  /(?:^|\s)(?:and|or|but|because|so|if|then|the|a|an|to|for|with|about|um|uh|let me|show me|i was thinking)[.!?]?$/iu;

// Estimate a pause from the last transcribed phrase, not from stale earlier text.
// Transcribers often add a period even after an unfinished thought.
function pauseFor(text: string) {
  const end = text.trimEnd();
  if (!end || /(?:\.{2,}|[…,:;—–-])$/u.test(end) || unfinished.test(end)) return maxTurnPause;
  if (/[?？]$/u.test(end)) return 850;
  if (/[.!。！]$/u.test(end)) return 1100;
  return 1550;
}

/** A pause and a completed transcription are both required to send one chat turn. */
export class VoiceDraft {
  private controller = new AbortController();
  private queue = Promise.resolve();
  private queuedBytes = 0;
  private endedAt?: number;
  private pause = maxTurnPause;
  text = '';

  get pauseMs() {
    return this.queuedBytes ? maxTurnPause : this.pause;
  }

  constructor(
    private update: () => void,
    private send: (text: string, at: number) => void,
    private fail: (error: Error) => void,
  ) {}

  cancel() {
    this.controller.abort();
  }

  resume() {
    this.endedAt = undefined;
  }

  segment(audio: Blob) {
    this.queuedBytes += audio.size;
    if (this.queuedBytes > maxRecordingBytes) return this.fail(new VoiceLimitError());
    // Serialize provider requests so a slow segment cannot reorder words or flood the gateway.
    const { signal } = this.controller;
    this.queue = this.queue
      .then(async () => {
        if (signal.aborted) return;
        const upload = AbortSignal.any([signal, AbortSignal.timeout(65_000)]);
        const text = await transcribe(audio, upload, true);
        if (signal.aborted) return;
        this.text = `${this.text} ${text}`.trim();
        if (this.text.length > voiceLimit) return this.fail(new VoiceLimitError());
        this.queuedBytes -= audio.size;
        this.pause = pauseFor(text);
        this.update();
        this.finish();
      })
      .catch((error: Error) => {
        if (!signal.aborted) this.fail(error);
      });
  }

  quiet(at: number) {
    this.endedAt = at;
    this.finish();
  }

  private finish() {
    if (this.endedAt !== undefined && !this.queuedBytes) this.send(this.text, this.endedAt);
  }
}
