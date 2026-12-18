import { request } from '../apiRequest.ts';
import { RealtimeInput, type InputEvents } from './realtimeInput.ts';
import { RealtimeOutput, type OutputEvent } from './realtimeOutput.ts';

const disconnected = 'WebRTC disconnected. Check your network and resume voice to reconnect.';

type ServerEvent = OutputEvent & {
  item_id?: string;
  delta?: string;
  transcript?: string;
  error?: { code?: string };
};

export class RealtimeVoice {
  readonly input: RealtimeInput;
  readonly output: RealtimeOutput;
  private peer = new RTCPeerConnection();
  private channel = this.peer.createDataChannel('oai-events');
  private track?: MediaStreamTrack;

  constructor(
    context: AudioContext,
    private signal: AbortSignal,
    private events: InputEvents,
  ) {
    this.input = new RealtimeInput(events, (type) => this.send({ type }));
    this.output = new RealtimeOutput(context, (event) => this.send(event));
    signal.addEventListener(
      'abort',
      () => {
        this.input.reset();
        this.channel.close();
        this.peer.close();
      },
      { once: true },
    );
    this.peer.ontrack = ({ track }) => {
      if (signal.aborted) return;
      this.output.attach(track, signal);
      track.onended = this.fail;
    };
    this.peer.onconnectionstatechange = () => {
      if (['closed', 'failed', 'disconnected'].includes(this.peer.connectionState)) this.fail();
    };
    this.channel.onclose = this.channel.onerror = this.fail;
    this.channel.onmessage = ({ data }: MessageEvent<string>) => {
      if (signal.aborted) return;
      try {
        this.receive(JSON.parse(data));
      } catch {
        this.fail();
      }
    };
  }

  private fail = () => {
    if (!this.signal.aborted) this.events.failed(disconnected);
  };

  private send(event: object) {
    if (this.signal.aborted) return;
    try {
      this.channel.send(JSON.stringify(event));
    } catch {
      this.fail();
    }
  }

  private receive(event: ServerEvent) {
    if (event.type === 'error') {
      // A stop can race the last generated sample.
      if (event.error?.code !== 'response_cancel_not_active') this.fail();
      return;
    }
    if (event.item_id) {
      const text = event.type.endsWith('.delta') ? event.delta : event.transcript;
      this.input.event(event.type, event.item_id, text);
    }
    this.output.event(event);
  }

  async connect(track: MediaStreamTrack) {
    this.track = track;
    track.enabled = false;
    this.peer.addTrack(track);
    const signal = AbortSignal.any([this.signal, AbortSignal.timeout(20_000)]);
    const offer = await this.peer.createOffer();
    await this.peer.setLocalDescription(offer);
    const { sdp } = await request<{ sdp: string }>(
      '/api/ui/speech/live-webrtc',
      'POST',
      { sdp: offer.sdp },
      { signal, redirect: 'error' },
    );
    signal.throwIfAborted();
    await this.peer.setRemoteDescription({ type: 'answer', sdp });
    signal.throwIfAborted();
    if (this.channel.readyState === 'open') return;
    await new Promise<void>((resolve, reject) => {
      this.channel.onopen = () => resolve();
      signal.addEventListener('abort', () => reject(new Error(disconnected)), { once: true });
    });
  }

  clearIdle() {
    this.send({ type: 'input_audio_buffer.clear' });
  }

  listen(enabled: boolean) {
    if (!this.track || this.track.enabled === enabled || this.signal.aborted) return;
    this.track.enabled = enabled;
    if (enabled) return;
    this.input.reset();
    this.send({ type: 'input_audio_buffer.clear' });
  }
}
