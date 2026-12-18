import { readSpeech, requestSpeech } from './speech.ts';

const jsonTypes = new Set(['application/json']);
const maxTranscriptBytes = 64 * 1024;

export async function transcribe(key: string, file: File, signal: AbortSignal) {
  const form = new FormData();
  form.set('file', file);
  form.set('model', 'gpt-transcribe');
  form.set('response_format', 'json');

  const response = await requestSpeech('audio/transcriptions', key, signal, form);
  const bytes = await readSpeech(response, jsonTypes, maxTranscriptBytes);
  const result: { text?: string } | null = JSON.parse(new TextDecoder().decode(bytes));
  if (typeof result?.text !== 'string') throw new Error('Invalid transcript');
  return result.text;
}
