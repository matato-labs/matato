import { request } from '../apiRequest.ts';

export const voiceModeKey = 'matato.voiceMode';

export function nativeEnabled() {
  try {
    return window.localStorage.getItem(voiceModeKey) === 'native';
  } catch {
    return false;
  }
}

type TurnEvent = { type: string; turn?: { role: string } };

/** Codex handles turn detection and delegation. Never send these transcripts as prompts. */
export class NativeCall {
  private peer = new RTCPeerConnection();
  private channel = this.peer.createDataChannel('oai-events');
  private audio = new Audio();
  private mic?: MediaStreamTrack;
  private speaking = false;

  constructor(
    private signal: AbortSignal,
    private phase: (value: 'listening' | 'speaking' | 'muted') => void,
    private failed: () => void,
  ) {
    signal.addEventListener(
      'abort',
      () => {
        this.mic?.stop();
        this.audio.srcObject = null;
        this.channel.close();
        this.peer.close();
      },
      { once: true },
    );
    const fail = () => {
      if (!signal.aborted) this.failed();
    };
    this.peer.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(this.peer.connectionState)) fail();
    };
    this.peer.ontrack = ({ track }) => {
      if (signal.aborted) return;
      this.audio.srcObject = new MediaStream([track]);
      void this.audio.play().catch(fail);
      track.onended = fail;
    };
    this.channel.onclose = this.channel.onerror = fail;
    this.channel.onmessage = ({ data }: MessageEvent<string>) => {
      if (signal.aborted) return;
      try {
        const event: TurnEvent = JSON.parse(data);
        if (event.type === 'error') return fail();
        if (event.type === 'output_transcript.added') this.speaking = true;
        if (event.type === 'turn.done' && event.turn?.role === 'assistant') {
          this.speaking = false;
          this.audio.muted = false;
        }
        this.update();
      } catch {
        fail();
      }
    };
  }

  private update() {
    if (this.channel.readyState !== 'open') return;
    this.phase(
      !this.mic?.enabled ? 'muted' : this.speaking && !this.audio.muted ? 'speaking' : 'listening',
    );
  }

  mute(muted: boolean) {
    if (this.mic) this.mic.enabled = !muted;
    this.update();
  }

  stopReply() {
    this.audio.muted = true;
    this.update();
  }

  async connect(id: string) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
    if (this.signal.aborted) return stream.getTracks().forEach((track) => track.stop());
    this.mic = stream.getAudioTracks()[0]!;
    this.mic.onended = () => {
      if (!this.signal.aborted) this.failed();
    };
    this.peer.addTrack(this.mic);
    const signal = AbortSignal.any([this.signal, AbortSignal.timeout(35000)]);
    const offer = await this.peer.createOffer();
    await this.peer.setLocalDescription(offer);
    const { sdp } = await request<{ sdp: string }>(
      `/api/ui/sessions/${encodeURIComponent(id)}/native-voice`,
      'POST',
      { sdp: offer.sdp },
      { signal, redirect: 'error' },
    );
    signal.throwIfAborted();
    await this.peer.setRemoteDescription({ type: 'answer', sdp });
    signal.throwIfAborted();
    if (this.channel.readyState !== 'open')
      await new Promise<void>((resolve, reject) => {
        this.channel.onopen = () => resolve();
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    this.update();
  }
}
