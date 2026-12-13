import captureModule from './voiceCaptureWorklet.ts?worker&url';
import type { CaptureFrame } from './voiceCaptureWorklet.ts';

interface CaptureEvents {
  canListen: () => boolean;
  interrupting: () => boolean;
  speechStart: (at: number) => void;
  segment: (audio: Blob) => void;
  quiet: (endedAt: number) => void;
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

// Keep breaths in one transcription and give the speaker time to collect their thoughts.
const segmentPause = 600;
const messagePause = 2000;
const leadIn = 480;

function detectSpeech(rate: number, events: CaptureEvents) {
  const frames: Array<CaptureFrame['pcm']> = [];
  let onset = 0;
  let silence = 0;
  let lastVoice = 0;
  let floor = 0.004;
  let recording = false;
  let betweenSegments = false;

  function reset() {
    frames.length = 0;
    onset = silence = 0;
    recording = betweenSegments = false;
  }

  function trigger() {
    if (events.interrupting()) return { threshold: 0.022, required: 320 };
    return { threshold: 0.014, required: betweenSegments ? 85 : 150 };
  }

  function start(level: number, duration: number) {
    const { threshold, required } = trigger();
    const voiced = level >= Math.max(threshold, floor * 3);
    if (!voiced) floor = Math.min(0.035, floor * 0.98 + level * 0.02);
    if (frames.length * duration > leadIn) frames.shift();

    // Tolerate a quiet consonant, but not a click, breath or brief playback echo.
    onset = Math.max(0, onset + (voiced ? duration : -duration));
    if (onset < required) return false;
    if (!betweenSegments) events.speechStart(Math.max(0, performance.now() - onset + duration));
    recording = true;
    onset = silence = 0;
    return true;
  }

  function waitForSpeech(duration: number) {
    if (!betweenSegments) return;
    silence += duration;
    if (silence < messagePause || onset > 0) return;
    events.quiet(lastVoice);
    reset();
  }

  function collect(level: number, duration: number) {
    const voiced = level >= Math.max(0.011, floor * 2);
    if (voiced) lastVoice = performance.now();
    silence = voiced ? 0 : silence + duration;
    const elapsed = frames.length * duration;
    const gap = elapsed >= 6000 ? 360 : segmentPause;
    if (silence < gap && elapsed < 12_000) return;

    const trim = Math.floor((silence - 180) / duration);
    if (trim > 0) frames.splice(-trim);
    events.segment(wave(frames, rate));
    frames.length = 0;
    recording = false;
    betweenSegments = true;
  }

  return ({ data: { pcm, level } }: MessageEvent<CaptureFrame>) => {
    if (!events.canListen()) return reset();
    const duration = (pcm.length / rate) * 1000;
    frames.push(pcm);
    if (!recording && !start(level, duration)) return waitForSpeech(duration);
    collect(level, duration);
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
