import type { SpeechProvider } from '../../domain/speech/index.ts';
import { keyName } from './client.ts';
import { negotiate } from './realtime.ts';
import { transcribe } from './speechToText.ts';
import { speak } from './textToSpeech.ts';

export { openaiDecisions } from './decisions.ts';

export const openaiSpeech: SpeechProvider = { keyName, transcribe, speak, negotiate };
