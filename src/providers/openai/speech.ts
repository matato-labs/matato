import { SpeechError } from '../../domain/speech/index.ts';
import { contentType, readLimitedBody } from '../../shared/httpBody.ts';
import { post } from './client.ts';

const reasons: Record<number, string> = {
  400: 'rejected the speech request. Check that the input is supported.',
  401: 'rejected the saved token. Replace it in Settings → Voice.',
  403: 'denied access. Check that the token has permission to use this speech model.',
  413: 'rejected the input because it was too large. Try a shorter request.',
  429: 'reached a usage or rate limit. Check your account limits and try again later.',
};

export async function requestSpeech(
  endpoint: 'audio/transcriptions' | 'realtime/calls',
  key: string,
  signal: AbortSignal,
  body: FormData | string,
) {
  const response = await post(endpoint, key, signal, body);
  if (response.status === 200 || (endpoint === 'realtime/calls' && response.status === 201))
    return response;

  await response.body?.cancel();
  throw speechFailure(response.status);
}

export function speechFailure(status: number) {
  const reason = reasons[status] ?? `could not complete the speech request (HTTP ${status}).`;
  return new SpeechError('provider', `OpenAI ${reason}`);
}

export async function readSpeech(response: Response, types: Set<string>, limit: number) {
  try {
    if (!types.has(contentType(response))) throw new Error('Invalid speech content type');
    const bytes = await readLimitedBody(response, limit);
    if (!bytes) throw new Error('Speech response too large');
    return bytes;
  } finally {
    await response.body?.cancel();
  }
}
