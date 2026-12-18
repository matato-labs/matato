import { readAloud } from '../../shared/speech.ts';

interface Reading {
  key: string;
  id?: string;
  generated: boolean;
  stopped: boolean;
  finish(error?: Error): void;
}

export interface OutputEvent {
  type: string;
  response_id?: string;
  response?: { id: string; status: string; metadata?: { reading?: string } };
}

/** Read Pi's text outside the microphone conversation. Gate locally before network cancellation. */
export class RealtimeOutput {
  private current?: Reading;
  private gate: GainNode;
  private analyser: AnalyserNode;

  constructor(
    private context: AudioContext,
    private send: (event: object) => void,
  ) {
    this.analyser = context.createAnalyser();
    this.gate = context.createGain();
    this.gate.gain.value = 0;
    this.analyser.connect(this.gate).connect(context.destination);
  }

  attach(track: MediaStreamTrack, signal: AbortSignal) {
    const stream = new MediaStream([track]);
    // Chromium needs a media sink to pull incoming RTP into Web Audio.
    const sink = new Audio();
    sink.muted = true;
    sink.autoplay = true;
    sink.srcObject = stream;
    const source = this.context.createMediaStreamSource(stream);
    signal.addEventListener(
      'abort',
      () => {
        sink.srcObject = null;
        source.disconnect();
      },
      { once: true },
    );
    source.connect(this.analyser);
  }

  event({ type, response, response_id }: OutputEvent) {
    const reading = this.current;
    if (!reading) return;
    if (type === 'response.created') return this.created(reading, response);
    if (!reading.id || (response?.id ?? response_id) !== reading.id) return;
    if (type === 'response.done') {
      if (response?.status !== 'completed') return reading.finish(new Error('Readback failed'));
      reading.generated = true;
    }
    if (type === 'output_audio_buffer.stopped') reading.stopped = true;
  }

  private created(reading: Reading, response: OutputEvent['response']) {
    if (response?.metadata?.reading !== reading.key) return;
    reading.id = response.id;
    this.gate.gain.value = 1;
  }

  speak(text: string, signal: AbortSignal, started: (sampleTime: number) => void) {
    signal.throwIfAborted();
    const key = crypto.randomUUID();
    const samples = new Float32Array(this.analyser.fftSize);
    return new Promise<void>((resolve, reject) => {
      let voiced = false;
      let drainedAt = 0;
      const finish = (error?: Error) => {
        if (this.current?.key !== key) return;
        clearInterval(check);
        clearTimeout(timeout);
        signal.removeEventListener('abort', stop);
        this.gate.gain.value = 0;
        this.current = undefined;
        if (error) reject(error);
        else resolve();
      };
      const reading: Reading = { key, generated: false, stopped: false, finish };
      this.current = reading;
      const stop = () => {
        finish();
        if (!reading.generated) this.send({ type: 'response.cancel', response_id: reading.id });
        this.send({ type: 'output_audio_buffer.clear' });
      };
      signal.addEventListener('abort', stop, { once: true });
      const timeout = setTimeout(() => finish(new Error('Readback timed out')), 90_000);
      function drain(sound: boolean) {
        if (!reading.stopped || !reading.generated) return;
        // RTP playout can trail the data channel's stop event.
        if (sound || !drainedAt) drainedAt = performance.now();
        if (performance.now() - drainedAt >= 200)
          finish(voiced ? undefined : new Error('Empty readback'));
      }

      const check = setInterval(() => {
        if (!reading.id) return;
        this.analyser.getFloatTimeDomainData(samples);
        const first = samples.findIndex((value) => Math.abs(value) > 0.003);
        if (!voiced && first >= 0) {
          voiced = true;
          started(this.context.currentTime - (samples.length - first) / this.context.sampleRate);
        }
        drain(first >= 0);
      }, 20);
      this.send({
        type: 'response.create',
        response: { ...readAloud(text), metadata: { reading: key } },
      });
    });
  }
}
