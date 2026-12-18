import WebSocket from 'ws';

import { readAloud } from '../../shared/speech.ts';
import { voiceModel } from './realtime.ts';
import { speechFailure } from './speech.ts';

const rate = 24_000;
const maxBytes = rate * 2 * 120;
const url = `wss://api.openai.com/v1/realtime?model=${voiceModel}`;

type SpeechEvent = {
  type: string;
  delta?: string;
  response?: { status: string };
  error?: { code: string };
};

/** A bounded mono PCM16 clip for the browser's regular audio player. */
class Clip {
  private pieces: Array<Buffer> = [];
  private bytes = 0;
  private complete = false;

  append(delta?: string) {
    if (this.complete || !delta || typeof delta !== 'string') throw new Error('Invalid audio');
    const chunk = Buffer.from(delta, 'base64');
    this.bytes += chunk.length;
    if (this.bytes > maxBytes || chunk.toString('base64') !== delta) throw new Error('Invalid PCM');
    this.pieces.push(chunk);
  }

  end() {
    this.complete = true;
  }

  wav() {
    if (!this.complete || !this.bytes || this.bytes % 2) throw new Error('Incomplete audio');
    const header = Buffer.alloc(44);
    header.write('RIFF');
    header.writeUInt32LE(36 + this.bytes, 4);
    header.write('WAVEfmt ', 8);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(rate, 24);
    header.writeUInt32LE(rate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(this.bytes, 40);
    return new Blob([header, Buffer.concat(this.pieces)]).stream();
  }
}

function reading(text: string) {
  const output = { voice: 'marin', format: { type: 'audio/pcm', rate } };
  const response = { ...readAloud(text), output_modalities: ['audio'], audio: { output } };
  return JSON.stringify({ type: 'response.create', response });
}

function connect(endpoint: string, options: WebSocket.ClientOptions) {
  return new WebSocket(endpoint, options);
}

/** One server-side Realtime connection per Listen clip. No microphone or call session. */
export async function speak(key: string, text: string, signal: AbortSignal, open = connect) {
  signal.throwIfAborted();
  const socket = open(url, {
    headers: { Authorization: `Bearer ${key}` },
    followRedirects: false,
    maxPayload: 1024 * 1024,
    perMessageDeflate: false,
  });
  const clip = new Clip();
  let abort!: () => void;
  try {
    await new Promise<void>((resolve, reject) => {
      abort = () => reject(new Error('Readback cancelled'));
      signal.addEventListener('abort', abort, { once: true });
      socket.on('error', reject);
      socket.once('close', () => reject(new Error('Readback disconnected')));
      socket.once('unexpected-response', (_, response) => {
        response.destroy();
        reject(speechFailure(response.statusCode ?? 502));
      });
      socket.once('open', () => socket.send(reading(text)));
      socket.on('message', (data) => {
        try {
          const event: SpeechEvent = JSON.parse(data.toString());
          if (event.type === 'response.output_audio.delta') clip.append(event.delta);
          if (event.type === 'response.output_audio.done') clip.end();
          if (event.type === 'error')
            throw speechFailure(event.error?.code === 'rate_limit_exceeded' ? 429 : 400);
          if (event.type !== 'response.done') return;
          if (event.response?.status !== 'completed') throw new Error('Readback failed');
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
    return clip.wav();
  } finally {
    signal.removeEventListener('abort', abort);
    socket.terminate();
  }
}
