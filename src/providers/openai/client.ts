export const keyName = 'OPENAI_API_KEY';

export type Completion = {
  choices?: Array<{ finish_reason: string; message: { content?: string; refusal?: string } }>;
};

type Endpoint = 'audio/transcriptions' | 'chat/completions' | 'realtime/calls';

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
