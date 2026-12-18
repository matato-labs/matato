import type { SessionView } from '../apiTypes.ts';
import type { RealtimeOutput } from './realtimeOutput.ts';
import { VoicePhrases } from './voicePhrases.ts';

export function metric(name: string, start: number, end: number, toolObserved?: boolean) {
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
  private voiced = false;
  private measuredOutput = false;
  private phrases = new VoicePhrases();
  private started?: Promise<void>;
  private early?: AbortController;
  private grace?: number;

  constructor(
    private context: AudioContext,
    private active: AbortSignal,
    private turn: { id: string; endedAt: number; realtime: RealtimeOutput },
    private phase: (phase: 'speaking' | 'processing') => void,
  ) {}

  preview(view: SessionView, fail: (error: Error) => void) {
    this.toolObserved ||= Boolean(view.dialog || view.tool_running);
    if (this.final) return;
    if (this.withdrawPreview(view)) return this.cancelPreview();

    const block = Object.values(view.partial?.blocks ?? {}).find((part) => part.type === 'text');
    if (view.status !== 'working' || !block) {
      // The completed receipt may arrive after the last partial disappears.
      // Keep playing scheduled audio, but don't admit more from that snapshot.
      this.clearGrace();
      this.phrases.pause();
      return;
    }
    this.previewText(block.content, fail);
  }

  private withdrawPreview(view: SessionView) {
    if (this.toolObserved || view.status === 'retrying') return true;
    return view.partial && view.partial.turn_id !== this.turn.id;
  }

  private previewText(text: string, fail: (error: Error) => void) {
    if (!this.phrases.preview(text)) return this.cancelPreview();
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
    for (;;) {
      const phrase = await this.phrases.next();
      if (!phrase || signal.aborted) return;
      await this.turn.realtime.speak(phrase, signal, (sample) => {
        this.voiced = true;
        this.phase('speaking');
        if (this.measuredOutput) return;
        this.measuredOutput = true;
        this.output('first-output', this.turn.endedAt, sample, signal);
      });
      if (signal.aborted) return;
      this.voiced = false;
      this.phase('processing');
    }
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
    if (at != null && this.voiced) {
      metric('source-stop', at, performance.now());
      this.output('output-stop', at, cut, this.active);
    }
    this.voiced = false;
    this.measuredOutput = false;
  }
}
