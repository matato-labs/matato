import { speakableText } from '../../shared/speakableText.ts';
import { liveChunkCharacters, speechChunks } from './useSpeechPlayback.ts';

// Require a following space so a token boundary inside a URL or number cannot
// finish a sentence. Stop at the first piece of markup and wait for the receipt.
const sentence = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ,’'“”"-]{1,158}[.!?。！？](?=\s)/u;

function prose(content: string) {
  let length = 0;
  while (length < liveChunkCharacters) {
    const next = sentence.exec(content.slice(length))?.[0];
    if (!next || length + next.length > liveChunkCharacters) break;
    length += next.length;
    if (content[length] !== ' ') break;
    length++;
  }
  const text = content.slice(0, length).trimEnd();
  if (text && speakableText(text) === text) return text;
}

/** A single consumer pulls at playback speed. New snapshots replace, rather
 * than queue behind, any prose that has not yet gone to speech synthesis. */
export class VoicePhrases {
  private prefix = '';
  private partial = '';
  private remaining?: ReturnType<typeof speechChunks>;
  private wake?: () => void;

  private matches(content: string) {
    return (
      !this.prefix ||
      content === this.prefix ||
      (content.startsWith(this.prefix) && /\s/u.test(content[this.prefix.length]))
    );
  }

  preview(content: string) {
    if (!this.matches(content)) return false;
    this.partial = content;
    this.wake?.();
    return true;
  }

  get ready() {
    return Boolean(prose(this.partial));
  }

  pause() {
    this.partial = '';
  }

  finish(text: string) {
    if (!this.matches(text)) return false;
    this.remaining = speechChunks(text.slice(this.prefix.length).trim(), true);
    this.wake?.();
    return true;
  }

  close() {
    this.remaining = speechChunks('', true);
    this.wake?.();
  }

  async next(): Promise<string | undefined> {
    while (!this.remaining) {
      const rest = this.partial.slice(this.prefix.length);
      // Do not skip indentation, blank lines or other possible Markdown syntax.
      const separator = this.prefix ? ' ' : '';
      const text = rest.startsWith(separator) && prose(rest.slice(separator.length));
      if (text) {
        this.prefix += separator + text;
        return text;
      }
      await new Promise<void>((resolve) => (this.wake = resolve));
    }
    const phrase = this.remaining.next();
    if (!phrase.done) return phrase.value;
  }
}
