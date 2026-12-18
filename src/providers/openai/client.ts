export const keyName = 'OPENAI_API_KEY';

type Endpoint = 'audio/transcriptions' | 'audio/speech' | 'chat/completions';

export function post(
  endpoint: Endpoint,
  key: string,
  signal: AbortSignal,
  body: FormData | string,
) {
  return fetch(`https://api.openai.com/v1/${endpoint}`, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(typeof body === 'string' && { 'Content-Type': 'application/json' }),
    },
    body,
  });
}
