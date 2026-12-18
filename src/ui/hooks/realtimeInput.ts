import { voiceLimit } from '../../shared/speech.ts';

export interface InputEvents {
  update(): void;
  append(text: string): void;
  quiet(at: number): void;
  failed(message: string): void;
  pauseMs(): number;
}

type Commit = {
  id?: string;
  final?: string;
  discarded?: boolean;
  timer: ReturnType<typeof setTimeout>;
};

const failure = 'Live transcription stopped. Resume voice to reconnect.';

/** Deltas can precede commit acknowledgements. Only ordered finals may reach Pi. */
export class RealtimeInput {
  private commits: Array<Commit> = [];
  private partials = new Map<string, string>();
  // A paused or completed turn can still receive late transcription events.
  private retired: Array<string> = [];
  private recording = false;
  private onset = false;
  private endedAt?: number;
  private settle?: ReturnType<typeof setTimeout>;

  constructor(
    private events: InputEvents,
    private send: (type: string) => void,
  ) {}

  get partial() {
    return [...this.partials.values()].join(' ').trim();
  }

  // Hold a pending pause while the detector distinguishes speech from brief noise.
  setOnset(active: boolean) {
    if (this.onset === active) return;
    this.onset = active;
    if (active) clearTimeout(this.settle);
    else this.drain();
  }

  start() {
    this.onset = false;
    clearTimeout(this.settle);
    this.endedAt = undefined;
    this.recording = true;
  }

  commit(at: number) {
    if (!this.recording) return;
    this.recording = false;
    this.endedAt = at;
    const timer = setTimeout(() => this.events.failed(failure), 15_000);
    this.commits.push({ timer });
    this.send('input_audio_buffer.commit');
  }

  event(type: string, id: string, text?: string) {
    if (type === 'input_audio_buffer.committed') return this.acknowledge(id);
    if (this.retired.includes(id)) return;
    const entry = this.commits.find((item) => item.id === id);
    if (type === 'conversation.item.input_audio_transcription.delta')
      return this.preview(id, text, entry);
    if (!entry || entry.discarded) return;
    if (type === 'conversation.item.input_audio_transcription.failed')
      return this.events.failed(failure);
    if (type === 'conversation.item.input_audio_transcription.completed')
      this.complete(entry, text);
  }

  private complete(entry: Commit, text?: string) {
    if (entry.final !== undefined) return;
    if (typeof text !== 'string' || text.length > voiceLimit) return this.events.failed(failure);
    entry.final = text.trim();
    this.drain();
  }

  private acknowledge(id: string) {
    const next = this.commits.find((entry) => !entry.id);
    if (!next || !id) return this.events.failed(failure);
    next.id = id;
    if (next.discarded) this.removeDiscarded();
  }

  private acceptsUnboundDelta() {
    // Until a discarded commit is acknowledged, an unbound delta could belong to it.
    if (this.commits.some((item) => item.discarded)) return false;
    return this.recording || this.commits.some((item) => !item.id);
  }

  private preview(id: string, text?: string, entry?: Commit) {
    if (!entry && !this.acceptsUnboundDelta()) return;

    if (!id || typeof text !== 'string') return this.events.failed(failure);
    this.partials.set(id, (this.partials.get(id) ?? '') + text);
    if (this.partial.length > voiceLimit) return this.events.failed(failure);
    this.events.update();
  }

  private drain() {
    while (this.commits[0]?.final !== undefined) {
      const entry = this.commits.shift()!;
      clearTimeout(entry.timer);
      this.retire(entry.id!);
      this.events.append(entry.final!);
    }
    const at = this.endedAt;
    if (this.onset || this.commits.length || at === undefined) return;
    // Hide the endpoint delay behind transcription, but keep extra thinking time for unfinished speech.
    const pause = this.events.pauseMs();
    this.settle = setTimeout(
      () => {
        this.endedAt = undefined;
        this.events.quiet(at);
      },
      Math.max(0, at + pause - performance.now()),
    );
  }

  private retire(id: string) {
    this.partials.delete(id);
    this.retired.push(id);
    if (this.retired.length > 64) this.retired.shift();
  }

  private removeDiscarded() {
    this.commits = this.commits.filter((entry) => {
      if (!entry.discarded || !entry.id) return true;
      this.retire(entry.id);
      return false;
    });
  }

  reset() {
    this.onset = false;
    clearTimeout(this.settle);
    this.recording = false;
    this.endedAt = undefined;
    for (const id of this.partials.keys()) this.retire(id);
    for (const entry of this.commits) {
      clearTimeout(entry.timer);
      entry.discarded = true;
    }
    this.removeDiscarded();
  }
}
