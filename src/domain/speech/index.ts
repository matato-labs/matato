type SpeechAudio = Promise<ReadableStream<Uint8Array>>;

export interface SpeechProvider {
  readonly keyName: string;
  negotiate(key: string, offer: string, signal: AbortSignal): Promise<string>;
  transcribe(key: string, file: File, signal: AbortSignal): Promise<string>;
  speak(key: string, text: string, signal: AbortSignal): SpeechAudio;
}

export class SpeechError extends Error {
  constructor(
    readonly code: 'unavailable' | 'cancelled' | 'timeout' | 'provider',
    message: string,
  ) {
    super(message);
  }
}

type SpeechOptions = {
  fetchSecret(key: string): string;
  provider: SpeechProvider;
  rewriteEnabled?: boolean;
  correctTranscript(text: string, signal: AbortSignal): Promise<string>;
};

function credential({ fetchSecret, provider }: SpeechOptions) {
  try {
    const key = fetchSecret(provider.keyName);
    if (key.trim()) return key;
  } catch {
    // Never pass a credential store error to the client or diagnostics.
  }
  throw new SpeechError(
    'unavailable',
    `Set ${provider.keyName} in Settings → Voice and unlock the host credential store.`,
  );
}

/** Read the saved provider key on each request. Cancel work on disconnect, timeout, or shutdown. */
export function createSpeechService(options: SpeechOptions) {
  const shutdown = new AbortController();

  async function run<T>(
    client: AbortSignal,
    call: (key: string, signal: AbortSignal) => Promise<T>,
  ) {
    const timeout = AbortSignal.timeout(60_000);
    const signal = AbortSignal.any([client, timeout, shutdown.signal]);
    if (signal.aborted) throw new SpeechError('cancelled', 'Speech request cancelled.');
    const key = credential(options);

    // A provider that misses cancellation must not hold an HTTP handler or block shutdown.
    let abort!: () => void;
    const interrupted = new Promise<never>((_resolve, reject) => {
      abort = () => reject(new Error('Speech request interrupted'));
      signal.addEventListener('abort', abort, { once: true });
    });
    try {
      return await Promise.race([call(key, signal), interrupted]);
    } catch (error) {
      if (timeout.aborted) throw new SpeechError('timeout', 'Speech request timed out.');
      if (signal.aborted) throw new SpeechError('cancelled', 'Speech request cancelled.');
      if (error instanceof SpeechError) throw error;
      throw new SpeechError(
        'provider',
        'Speech provider unavailable. Try again or check Settings → Voice.',
      );
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }

  return {
    negotiate(offer: string, signal: AbortSignal) {
      return run(signal, (key, active) => options.provider.negotiate(key, offer, active));
    },
    transcribe(file: File, signal: AbortSignal) {
      return run(signal, async (key, active) => {
        const text = await options.provider.transcribe(key, file, active);

        if (!options.rewriteEnabled) return text;

        try {
          return await options.correctTranscript(text, active);
        } catch {
          // Harness selection can fail before the proofreading process starts.
          active.throwIfAborted();
          return text;
        }
      });
    },
    speak(text: string, signal: AbortSignal) {
      return run(signal, (key, active) => options.provider.speak(key, text, active));
    },
    close() {
      shutdown.abort();
    },
  };
}

export type SpeechService = ReturnType<typeof createSpeechService>;
