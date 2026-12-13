import captureModule from './voiceCaptureWorklet.ts?worker&url';
import type { CaptureFrame } from './voiceCaptureWorklet.ts';

interface CaptureEvents {
  canListen: () => boolean;
  speechStart: (at: number) => void;
  utterance: (audio: Blob, endedAt: number) => void;
  failed: (message: string) => void;
}

function wave(frames: Array<CaptureFrame['pcm']>, rate: number) {
  const size = frames.length * frames[0].byteLength;
  // WAV and the capture samples are little-endian on the supported Chromium hosts.
  const format = new Uint32Array([16, 0x00010001, rate, rate * 2, 0x00100002]); // mono PCM16
  const riff = new Uint32Array([size + 36]);
  const data = new Uint32Array([size]);
  const header = ['RIFF', riff, 'WAVEfmt ', format, 'data', data];
  return new Blob([...header, ...frames], { type: 'audio/wav' });
}

/** Fixed-size frames. Keep 240 ms before onset and only 180 ms of the trailing pause. */
function detectSpeech(rate: number, events: CaptureEvents) {
  const frames: Array<CaptureFrame['pcm']> = [];
  let onset = 0;
  let silence = 0;
  let lastVoice = 0;
  let floor = 0.004;

  function reset() {
    frames.length = 0;
    onset = silence = 0;
  }

  function started(voiced: boolean, level: number, duration: number) {
    if (onset >= 130) return true;
    if (!voiced) floor = Math.min(0.035, floor * 0.98 + level * 0.02);
    if (frames.length * duration > 240) frames.shift();
    onset = voiced ? onset + duration : 0;
    if (onset < 130) return false;
    events.speechStart(Math.max(0, lastVoice - onset + duration));
    return true;
  }

  return ({ data: { pcm, level } }: MessageEvent<CaptureFrame>) => {
    if (!events.canListen()) return reset();
    const duration = (pcm.length / rate) * 1000;
    const voiced = level >= Math.max(0.014, floor * 3);
    if (voiced) lastVoice = performance.now();
    frames.push(pcm);

    if (!started(voiced, level, duration)) return;
    silence = voiced ? 0 : silence + duration;
    if (silence < 550 && frames.length * duration < 30_000) return;
    if (silence >= 550) frames.splice(-Math.floor((550 - 180) / duration));
    events.utterance(wave(frames, rate), lastVoice);
    reset();
  };
}

/** The activation aborts on every exit, including setup failure. */
export async function capture(context: AudioContext, signal: AbortSignal, events: CaptureEvents) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const tracks = stream.getTracks();
  const stop = () => tracks.forEach((track) => track.stop());
  if (signal.aborted) return stop();
  signal.addEventListener('abort', stop, { once: true });
  for (const track of tracks)
    track.onended = () => events.failed('Microphone disconnected. Reconnect it and resume voice.');

  await context.audioWorklet.addModule(captureModule);
  signal.throwIfAborted();
  const input = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'matato-voice-capture', { channelCount: 1 });
  node.port.onmessage = detectSpeech(context.sampleRate, events);
  node.onprocessorerror = () => events.failed('Microphone stopped. Resume voice to try again.');
  signal.addEventListener('abort', () => {
    node.port.onmessage = null;
    node.port.close();
    input.disconnect();
    node.disconnect();
  });
  input.connect(node).connect(context.destination);
}
