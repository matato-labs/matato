import { contentType } from '../../shared/httpBody.ts';
import { checkedPcm, speechPcmType } from '../../shared/speech.ts';
import { readSpeech, requestSpeech } from './speech.ts';

const wavTypes = new Set(['audio/wav', 'audio/wave', 'audio/x-wav', 'application/octet-stream']);
const maxAudioBytes = 16 * 1024 * 1024;

async function pcmStream(response: Response, signal: AbortSignal) {
  if (!response.body || ![speechPcmType, 'audio/pcm'].includes(contentType(response))) {
    await response.body?.cancel();
    throw new Error('Invalid PCM response');
  }
  return checkedPcm(response.body, signal);
}

export async function speak(key: string, input: string, signal: AbortSignal, live: boolean) {
  const body = JSON.stringify({
    model: 'gpt-4o-mini-tts',
    voice: 'echo',
    speed: 1.1,
    input,
    response_format: live ? 'pcm' : 'wav',
  });
  const response = await requestSpeech('audio/speech', key, signal, body);
  if (live) return pcmStream(response, signal);

  const bytes = await readSpeech(response, wavTypes, maxAudioBytes);
  const header = new TextDecoder().decode(bytes.subarray(0, 12));
  if (bytes.length <= 44 || !header.startsWith('RIFF') || !header.endsWith('WAVE'))
    throw new Error('Invalid WAV response');
  return new Blob([bytes]).stream();
}
