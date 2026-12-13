declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

export type CaptureFrame = { pcm: Int16Array<ArrayBuffer>; level: number };

/** Deliver about 20 ms of audio at a time; the worklet itself outputs silence. */
class VoiceCapture extends AudioWorkletProcessor {
  private readonly pcm = new Int16Array(1024);
  private offset = 0;
  private energy = 0;

  process(inputs: Array<Array<Float32Array>>) {
    for (const sample of inputs[0]?.[0] ?? []) {
      this.energy += sample * sample;
      this.pcm[this.offset++] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      if (this.offset < this.pcm.length) continue;

      const level = Math.sqrt(this.energy / this.offset);
      this.port.postMessage({ pcm: this.pcm, level } satisfies CaptureFrame);
      this.offset = this.energy = 0;
    }
    return true;
  }
}

registerProcessor('matato-voice-capture', VoiceCapture);
