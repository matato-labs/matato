declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

declare const sampleRate: number;
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

export type CaptureFrame = { duration: number; level: number };

/** Only level and elapsed time leave the worklet. The microphone track carries audio. */
class VoiceCapture extends AudioWorkletProcessor {
  private samples = 0;
  private energy = 0;

  process(inputs: Array<Array<Float32Array>>) {
    for (const sample of inputs[0]?.[0] ?? []) {
      this.energy += sample * sample;
      if (++this.samples < 1024) continue;
      const level = Math.sqrt(this.energy / this.samples);
      const duration = (this.samples / sampleRate) * 1000;
      this.port.postMessage({ duration, level } satisfies CaptureFrame);
      this.samples = this.energy = 0;
    }
    return true;
  }
}

registerProcessor('matato-voice-capture', VoiceCapture);
