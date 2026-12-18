import { act } from '@testing-library/react';
import { fn } from 'jest-mock';

import { stubGlobal } from './globals.ts';

export function microphone() {
  const stopTrack = fn();
  const track = { enabled: true, stop: stopTrack };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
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

type Command = {
  type: string;
  response?: { metadata: { reading: string }; input: Array<{ content: Array<{ text: string }> }> };
};

export class Peer {
  commands: Array<Command> = [];
  channel = {
    readyState: 'open',
    send: (body: string) => this.commands.push(JSON.parse(body)),
    close: fn(),
    onmessage: (_event: { data: string }) => {},
    onerror: () => {},
  };
  get readings() {
    return this.commands.flatMap(({ response }) =>
      response ? [response.input[0].content[0].text] : [],
    );
  }

  complete(transcript: string, id = 'item') {
    this.emit('input_audio_buffer.committed', { item_id: id });
    this.emit('conversation.item.input_audio_transcription.completed', { transcript, item_id: id });
  }

  play() {
    const response = this.commands.at(-1)?.response;
    if (!response) throw new Error('No reading requested');
    this.emit('response.created', { response: { ...response, id: response.metadata.reading } });
  }

  createDataChannel = () => this.channel;
  addTrack = fn();
  createOffer = async () => ({ sdp: 'offer' });
  setLocalDescription = fn();
  setRemoteDescription = fn();
  close = fn();

  emit(type: string, fields = {}) {
    this.channel.onmessage({ data: JSON.stringify({ type, item_id: 'item', ...fields }) });
  }
}

export function liveAudio() {
  const mic = microphone();
  const peer = new Peer();
  stubGlobal(
    'RTCPeerConnection',
    class {
      constructor() {
        return peer;
      }
    },
  );
  const sound = { level: 0.5 };
  const gate = { gain: { value: 0 }, connect: fn() };
  const port = { onmessage: fn(), close: fn() };
  class Worklet {
    port = port;
    connect = fn();
    disconnect = fn();
  }
  let suspend: () => void;
  class Context extends EventTarget {
    sampleRate = 48_000;
    currentTime = 1;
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
    createGain = () => gate;
    createAnalyser = () => ({
      connect: () => gate,
      fftSize: 1024,
      getFloatTimeDomainData: (array: Float32Array) => array.fill(sound.level),
    });
  }
  stubGlobal('AudioContext', Context);
  stubGlobal('AudioWorkletNode', Worklet);

  function feed(level: number, ms: number) {
    const duration = 1024 / 48;
    act(() => {
      for (let i = 0; i < ms / duration; i++) port.onmessage({ data: { duration, level } });
    });
  }
  function frames(...levels: Array<number>) {
    for (const level of levels) feed(level, level ? 560 : 2100);
  }
  function suspendAudio() {
    act(suspend);
  }
  return { ...mic, peer, gate, sound, frames, feed, suspendAudio };
}
