import { act } from '@testing-library/react';
import { fn } from 'jest-mock';

import { stubGlobal } from './globals.ts';

export function microphone() {
  const stopTrack = fn();
  const stream = { getTracks: () => [{ stop: stopTrack }] };
  const getUserMedia = fn(async () => stream);
  stubGlobal('navigator', Object.create(navigator, { mediaDevices: { value: { getUserMedia } } }));
  let emit: BrowserRecorder['ondataavailable'] = null;
  class BrowserRecorder {
    static isTypeSupported = (type: string) => type === 'audio/webm';
    mimeType = 'audio/webm;codecs=opus';
    state = 'inactive';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() {
      this.state = 'recording';
      emit = this.ondataavailable;
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['audio bytes']) });
      this.onstop?.();
    }
  }
  stubGlobal('MediaRecorder', BrowserRecorder);
  const chunk = (data: Blob) => emit?.({ data });
  return { stream, getUserMedia, stopTrack, chunk };
}

// Deliver the short clip on demand. Node 24.22 rejects a BYOB read larger
// than the remaining bytes if the response has already closed.
export function shortAudio() {
  const stream = new ReadableStream({
    type: 'bytes',
    pull(controller) {
      controller.enqueue(new Uint8Array(960).fill(20));
      controller.close();
      controller.byobRequest?.respond(0);
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/octet-stream' } });
}

export function liveAudio() {
  const mic = microphone();
  const stop = fn();
  const start = fn<(at: number) => void>();
  const clock = { now: 1 };
  const sources: Array<{ onended?: () => void }> = [];
  const port = { onmessage: fn(), close: fn() };
  class Worklet {
    port = port;
    connect = fn();
    disconnect = fn();
  }
  let suspend: () => void;
  class Context extends EventTarget {
    sampleRate = 48_000;
    get currentTime() {
      return clock.now;
    }
    state: AudioContextState = 'running';
    constructor() {
      super();
      suspend = () => {
        this.state = 'suspended';
        this.dispatchEvent(new Event('statechange'));
      };
    }
    audioWorklet = { addModule: fn() };
    resume = fn(async () => {});
    close = async () => {};
    createMediaStreamSource = () => ({ connect: (node: Worklet) => node, disconnect: fn() });
    createBufferSource() {
      const source = { start, stop, connect: fn(), disconnect: fn(), onended: undefined };
      sources.push(source);
      return source;
    }
    createBuffer = (_channels: number, samples: number, rate: number) => ({
      duration: samples / rate,
      getChannelData: () => new Float32Array(samples),
    });
  }
  stubGlobal('AudioContext', Context);
  stubGlobal('AudioWorkletNode', Worklet);

  function feed(level: number, ms: number) {
    const pcm = new Int16Array(1024);
    act(() => {
      for (let i = 0; i < (ms * 48) / pcm.length; i++) port.onmessage({ data: { pcm, level } });
    });
  }
  function frames(...levels: Array<number>) {
    for (const level of levels) feed(level, level ? 560 : 2100);
  }
  function suspendAudio() {
    act(suspend);
  }
  function endClip() {
    act(() => sources.shift()?.onended?.());
  }
  return { ...mic, start, stop, frames, feed, suspendAudio, clock, endClip };
}
