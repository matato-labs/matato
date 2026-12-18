import { maxRecordingSeconds } from '../../shared/speech.ts';
import type { RealtimeVoice } from './realtimeVoice.ts';
import captureModule from './voiceCaptureWorklet.ts?worker&url';
import type { CaptureFrame } from './voiceCaptureWorklet.ts';

interface CaptureEvents {
  realtime: RealtimeVoice;
  canListen: () => boolean;
  playing: () => boolean;
  speechStart: (at: number) => void;
  failed: (message: string) => void;
}

// gpt-live-transcribe requires manual commits. Media travels only over the peer track.
function detectSpeech(events: CaptureEvents) {
  const { realtime } = events;
  let elapsed = 0;
  let idle = 0;
  let onset = 0;
  let silence = 0;
  let lastVoice = 0;
  let floor = 0.004;
  let recording = false;

  function reset() {
    onset = silence = elapsed = idle = 0;
    recording = false;
  }

  function start(level: number, duration: number) {
    const playing = events.playing();
    const voiced = level >= Math.max(playing ? 0.022 : 0.014, floor * 3);
    if (!voiced) floor = Math.min(0.035, floor * 0.98 + level * 0.02);
    // Tolerate a quiet consonant, but not a click, breath or brief playback echo.
    onset = Math.max(0, onset + (voiced ? duration : -duration));
    if (onset < (playing ? 320 : 150)) {
      realtime.input.setOnset(onset > 0);
      return false;
    }
    realtime.input.start();
    events.speechStart(Math.max(0, performance.now() - onset + duration));
    recording = true;
    return true;
  }

  function waitForSpeech(duration: number) {
    if (onset) return;
    idle += duration;
    if (idle <= 10_000) return;
    realtime.clearIdle();
    idle = 0;
  }

  return ({ data: { level, duration } }: MessageEvent<CaptureFrame>) => {
    if (!events.canListen()) return reset();
    if (!recording && !start(level, duration)) return waitForSpeech(duration);
    const voiced = level >= Math.max(0.011, floor * 2);
    if (voiced) lastVoice = performance.now();
    silence = voiced ? 0 : silence + duration;
    elapsed += duration;
    if (elapsed >= maxRecordingSeconds * 1000)
      return events.failed('Message not sent. Try a shorter voice message.');
    if (silence < 380) return;
    realtime.input.commit(lastVoice);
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

  await Promise.all([
    context.audioWorklet.addModule(captureModule),
    events.realtime.connect(stream.getAudioTracks()[0]),
  ]);
  signal.throwIfAborted();
  const input = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'matato-voice-capture', {
    channelCount: 1,
  });
  node.port.onmessage = detectSpeech(events);
  node.onprocessorerror = () => events.failed('Microphone stopped. Resume voice to try again.');
  signal.addEventListener('abort', () => {
    node.port.onmessage = null;
    node.port.close();
    input.disconnect();
    node.disconnect();
  });
  input.connect(node).connect(context.destination);
}
