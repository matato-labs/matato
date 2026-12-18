import { readSpeech, requestSpeech } from './speech.ts';

export const voiceModel = 'gpt-realtime-2.1-mini';

// Pi owns the conversation. Never ask the voice model to respond to microphone audio.
const session = {
  type: 'realtime',
  model: voiceModel,
  audio: {
    input: { transcription: { model: 'gpt-live-transcribe' }, turn_detection: null },
    output: { voice: 'marin' },
  },
};

export async function negotiate(key: string, offer: string, signal: AbortSignal) {
  const form = new FormData();
  form.set('sdp', offer);
  form.set('session', JSON.stringify(session));
  const response = await requestSpeech('realtime/calls', key, signal, form);
  const types = new Set(['application/sdp', 'text/plain']);
  const bytes = await readSpeech(response, types, 64 * 1024);
  const answer = new TextDecoder().decode(bytes);
  if (!/^v=0\r?\n/.test(answer)) throw new Error('Invalid WebRTC answer');
  return answer;
}
