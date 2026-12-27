import { request } from '../apiRequest.ts';

export const voiceModeKey = 'matato.voiceMode';

export const voiceModeError =
  'Could not read the live call mode. Check browser storage and try again.';

export function readVoiceMode(): 'api' | 'native' | undefined {
  try {
    const mode = window.localStorage.getItem(voiceModeKey) ?? 'api';
    if (mode === 'api' || mode === 'native') return mode;
  } catch {
    return undefined;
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
    private phase: (value: 'listening' | 'speaking' | 'speakingWhileMuted' | 'muted') => void,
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
    this.peer.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(this.peer.connectionState)) this.fail();
    };
    this.peer.ontrack = ({ track }) => {
      if (signal.aborted) return;
      this.audio.srcObject = new MediaStream([track]);
      void this.audio.play().catch(this.fail);
      track.onended = this.fail;
    };
    this.channel.onclose = this.channel.onerror = this.fail;
    this.channel.onmessage = ({ data }: MessageEvent<string>) => {
      if (signal.aborted) return;
      try {
        const event: TurnEvent = JSON.parse(data);
        if (event.type === 'error') return this.fail();
        if (event.type === 'output_transcript.added') this.speaking = true;
        if (event.type === 'turn.done' && event.turn?.role === 'assistant') {
          this.speaking = false;
          this.audio.muted = false;
        }
        this.update();
      } catch {
        this.fail();
      }
    };
  }

  private fail = () => {
    if (!this.signal.aborted) this.failed();
  };

  private update() {
    if (this.channel.readyState !== 'open') return;
    const playing = this.speaking && !this.audio.muted;
    if (!this.mic?.enabled) return this.phase(playing ? 'speakingWhileMuted' : 'muted');
    this.phase(playing ? 'speaking' : 'listening');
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
    this.mic.onended = this.fail;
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
