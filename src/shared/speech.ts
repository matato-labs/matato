/** Bounds for a single recording or synthesized audio segment. */
export const maxRecordingSeconds = 120;
export const maxRecordingBytes = 10 * 1024 * 1024;

// A UTF-8 byte budget conservatively bounds input to the speech model's 2,000 tokens.
export const maxPlaybackBytes = 2000;

export const speechPcmRate = 24_000;
export const speechPcmType = 'application/octet-stream';
export const maxSpeechPcmBytes = speechPcmRate * 2 * 120;
export const voiceLimit = 12_000;

/** Bound each streamed segment and reject empty or truncated 16-bit samples. */
export function checkedPcm(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  let bytes = 0;
  const check = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > maxSpeechPcmBytes) throw new Error('Voice audio exceeds its limit');
      controller.enqueue(chunk);
    },
    flush() {
      if (!bytes || bytes % 2) throw new Error('Incomplete voice audio');
    },
  });
  return body.pipeThrough(check, { signal });
}

export const waitingForVoice = ['queued', 'dispatching', 'running', 'waiting'] as const;

export type VoiceReceipt = {
  turn_id: string;
  status: (typeof waitingForVoice)[number] | 'uncertain' | 'completed' | 'failed' | 'cancelled';
  reply?: string;
};
