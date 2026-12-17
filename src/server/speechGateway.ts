import { SpeechError, type SpeechGateway } from '../domain/speech/index.ts';
import { checkedPcm, speechPcmType } from '../shared/speech.ts';
import { correctTranscript } from './correctTranscript.ts';
import { contentType, readBytes } from './requestBody.ts';

type Operation = 'transcriptions' | 'speech';
type ProviderFetch = (url: string, init: RequestInit) => Promise<Response>;
type Portkey = { routeSpeechRequest(request: Request, send: ProviderFetch): Promise<Response> };

const wavTypes = new Set(['audio/wav', 'audio/wave', 'audio/x-wav', 'application/octet-stream']);
const maxAudioBytes = 16 * 1024 * 1024;
const maxTranscriptBytes = 64 * 1024;

const reasons: Record<number, string> = {
  400: 'rejected the speech request. Check that the input is supported.',
  401: 'rejected the saved token. Replace it in Settings → Voice.',
  403: 'denied access. Check that the token has permission to use this speech model.',
  413: 'rejected the input because it was too large. Try a shorter request.',
  429: 'reached a usage or rate limit. Check your account limits and try again later.',
};

function invalidResponse() {
  return new Error('Invalid speech provider response.');
}

function isWave(bytes: Buffer) {
  return (
    bytes.length > 44 &&
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.toString('latin1', 8, 12) === 'WAVE'
  );
}

/** Stream only raw mono PCM. Never forward provider headers. */
async function pcmResponse(response: Response, signal: AbortSignal) {
  const type = contentType(response);
  if (response.status !== 200 || !response.body || ![speechPcmType, 'audio/pcm'].includes(type)) {
    await response.body?.cancel();
    throw invalidResponse();
  }

  const headers = { 'Content-Type': speechPcmType };
  return new Response(checkedPcm(response.body, signal), { headers });
}

// Portkey processes provider responses. Bound and sanitize each one before handing it to Portkey.
async function providerResponse(response: Response, playback: boolean) {
  try {
    const type = contentType(response);
    const expectedType = playback ? wavTypes.has(type) : type === 'application/json';
    if (response.status !== 200 || !expectedType) throw invalidResponse();

    const bytes = await readBytes(response, playback ? maxAudioBytes : maxTranscriptBytes);
    if (playback && !isWave(bytes)) throw invalidResponse();

    return new Response(bytes, {
      headers: { 'content-type': playback ? 'audio/wav' : 'application/json' },
    });
  } finally {
    await response.body?.cancel();
  }
}

/** Dispatch to the bundled Portkey handlers in memory. No process or listener is started. */
async function send(
  key: string,
  target: Operation | 'live',
  body: FormData | string,
  signal: AbortSignal,
) {
  const operation = target === 'live' ? 'speech' : target;
  // src/server and each packaged entry point (dist/server, desktop, cli) are two levels deep.
  const path = new URL('../../dist/speech/portkey.mjs', import.meta.url);
  const portkey: Portkey = await import(path.href);
  signal.throwIfAborted();

  const headers = new Headers({ authorization: `Bearer ${key}`, 'x-portkey-provider': 'openai' });
  if (typeof body === 'string') headers.set('content-type', 'application/json');
  const request = new Request(`https://gateway.invalid/v1/audio/${operation}`, {
    method: 'POST',
    headers,
    body,
    signal,
  });

  // Portkey wraps transport errors. Keep the upstream HTTP status, never its body or headers.
  let rejectedStatus: number | undefined;
  let sent = false;
  const response = await portkey.routeSpeechRequest(request, async (url, init) => {
    if (sent || url !== `https://api.openai.com/v1/audio/${operation}` || init.method !== 'POST')
      throw new Error('Invalid speech route.');
    sent = true;
    signal.throwIfAborted();

    const upstream = await fetch(url, { ...init, signal, redirect: 'error' });
    if (!upstream.ok) rejectedStatus = upstream.status;
    if (target === 'live' && upstream.ok) return pcmResponse(upstream, signal);
    return providerResponse(upstream, operation === 'speech');
  });

  signal.throwIfAborted();
  if (!response.ok && rejectedStatus !== undefined) {
    const reason =
      reasons[rejectedStatus] ?? `could not complete the speech request (HTTP ${rejectedStatus}).`;
    throw new SpeechError('provider', `OpenAI ${reason}`);
  }
  if (!response.ok) throw invalidResponse();
  return response;
}

export const speechGateway: SpeechGateway = {
  async transcribe(key, file, signal, live) {
    const form = new FormData();
    form.set('file', file);
    form.set('model', 'whisper-1');
    form.set('response_format', 'json');

    const response = await send(key, 'transcriptions', form, signal);
    const result = (await response.json()) as { text?: string } | null;
    if (typeof result?.text !== 'string') throw invalidResponse();
    if (!live || !result.text.trim()) return result.text;
    return correctTranscript(key, result.text, signal);
  },
  async speak(key, input, signal, live) {
    const body = JSON.stringify({
      model: 'gpt-4o-mini-tts',
      voice: 'echo',
      input,
      response_format: live ? 'pcm' : 'wav',
    });
    const response = await send(key, live ? 'live' : 'speech', body, signal);
    const type = live ? speechPcmType : 'audio/wav';
    if (!response.body || contentType(response) !== type) throw invalidResponse();
    return response.body;
  },
};
