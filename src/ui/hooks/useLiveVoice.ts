import { useLayoutEffect, useState } from 'react';

import { waitingForVoice, type VoiceReceipt } from '../../shared/speech.ts';
import { speakableText } from '../../shared/speakableText.ts';
import { api } from '../api.ts';
import { ApiError } from '../apiRequest.ts';
import type { SessionView } from '../apiTypes.ts';
import { maxTurnPause, VoiceDraft, VoiceLimitError } from './voiceDraft.ts';
import { useChatError } from '../components/chatError.tsx';
import { useSession } from './useSession.ts';
import { NativeCall, readVoiceMode, voiceModeError } from './nativeVoice.ts';
import { RealtimeVoice } from './realtimeVoice.ts';
import { capture } from './voiceMicrophone.ts';
import { metric, VoiceReply } from './voicePlayback.ts';

const labels = {
  off: '',
  starting: 'Connecting',
  connecting: 'Connecting',
  listening: 'Listening',
  recording: 'Transcribing',
  transcribing: 'Transcribing',
  sending: 'Working',
  processing: 'Thinking',
  speaking: 'Speaking',
  speakingWhileMuted: 'Speaking · Microphone muted',
  muted: 'Muted',
  disconnected: 'Paused',
  error: 'Paused',
};

type Phase = keyof typeof labels;
type State = {
  callId?: string;
  phase: Phase;
  turnId?: string;
};
const off: State = { phase: 'off' };
const interrupted =
  'The call was interrupted. End the call and check unfinished actions before retrying.';
const uncertain = 'The reply is unconfirmed. Check any external actions before retrying.';

function pause(view?: SessionView, turnId?: string) {
  if (view?.dialog || view?.status === 'interrupted') return 'Paused';
  if (view?.queued_turns?.some((turn) => turn.id === turnId)) return 'Working';
}

function callStatus({ phase, turnId }: State, view?: SessionView) {
  if (phase !== 'listening' && phase !== 'processing') return labels[phase];
  return pause(view, turnId) ?? (view?.tool_running ? 'Working' : labels[phase]);
}

function problem(error: Error, phase: Phase) {
  if (error instanceof ApiError || error instanceof VoiceLimitError) return error.message;
  if (['NotAllowedError', 'SecurityError'].includes(error?.name))
    return 'Microphone access was denied. Allow access, then resume voice or keep typing.';
  if (error?.name === 'NotFoundError') return 'No microphone found. Connect one and resume voice.';
  if (phase === 'starting') return 'Could not connect the call. Check your microphone and network.';
  if (phase === 'transcribing') return 'Transcription failed. Check Settings → Voice.';
  return 'Could not play the reply. Resume voice to keep talking.';
}

function needsVoiceSettings(error: Error) {
  return error instanceof ApiError && error.status === 503;
}

function checkMicrophone(view?: SessionView) {
  if (view?.status === 'interrupted') return interrupted;
  const audio = window.AudioContext && window.AudioWorkletNode && globalThis.RTCPeerConnection;
  if (!audio || !navigator.mediaDevices?.getUserMedia || !globalThis.crypto?.randomUUID)
    return 'Voice needs a supported browser on HTTPS or localhost. You can still type.';
}

/** Each activation owns its microphone. Stopping a reply never aborts the activation or the bot. */
class Voice {
  private state = off;
  private view?: SessionView;
  private active?: AbortController;
  private reply?: VoiceReply;
  private draft?: VoiceDraft;
  private native?: NativeCall;
  private realtime?: RealtimeVoice;
  private firstSpeech?: number;
  private pending?: { id: string; key: string };
  private callId?: string;
  private decisions = true;

  constructor(
    private id: string,
    private publish: (state: State) => void,
    private report: ReturnType<typeof useChatError>,
  ) {}

  private set(phase: Phase, turnId = this.state.turnId) {
    this.state = phase === 'off' ? off : { callId: this.callId, phase, turnId };
    this.realtime?.listen(this.canListen());
    this.publish(this.state);
  }

  private suspend(
    phase: 'off' | 'muted' | 'disconnected' | 'error',
    error?: string,
    settings = false,
  ) {
    this.reply?.stop();
    this.reply = undefined;
    this.discardDraft();
    this.active?.abort();
    if (this.native && this.callId) this.hangUp(this.callId);
    if (this.native) this.callId = undefined;
    this.native = undefined;
    this.active = undefined;
    this.realtime = undefined;
    this.set(phase);
    if (error) this.report?.(error, settings);
  }

  private hangUp(id: string) {
    void api
      .endCall(id)
      .catch(() =>
        this.report?.('Could not confirm hang-up. The call will close after disconnecting.'),
      );
  }

  end = () => {
    if (this.callId) this.hangUp(this.callId);
    this.callId = undefined;
    this.suspend('off');
  };
  mute = () => {
    if (this.native && this.state.phase !== 'starting') return this.native.mute(true);
    this.suspend('muted');
  };

  stopReply = (at = performance.now()) => {
    if (this.native) return this.native.stopReply();
    if (!this.reply) return;
    this.reply.stop(at);
    this.reply = undefined;
    this.set('listening');
  };

  sync(view: SessionView | undefined, live: boolean, visible: boolean, connecting: boolean) {
    this.view = view;
    if (this.state.phase === 'off') return;
    if (!visible || document.hidden) return this.end();
    if (connecting) return;
    if (!live) return this.disconnect();
    if (this.state.phase === 'connecting') this.set('listening');
    if (this.active) this.observe(view);
  }

  private disconnect() {
    if (this.active) this.suspend('disconnected', 'Call disconnected. Resume voice to reconnect.');
  }

  private interruptedCall(view?: SessionView) {
    return view?.status === 'interrupted' || (this.native && view?.status === 'failed');
  }

  private observe(view?: SessionView) {
    if (this.interruptedCall(view)) return this.suspend('error', interrupted);
    this.realtime?.listen(this.canListen());
    if (this.draft && pause(view, this.state.turnId)) {
      this.discardDraft();
      this.set('listening');
    }
    const reply = this.reply;
    if (!reply || !view) return;
    if (view.dialog && reply.final) return this.stopReply();
    reply.preview(view, this.failure(reply.abort.signal));
  }

  private canListen() {
    return (
      !!this.active &&
      !this.active.signal.aborted &&
      !['starting', 'connecting', 'sending'].includes(this.state.phase) &&
      !pause(this.view, this.state.turnId)
    );
  }

  private discardDraft() {
    this.draft?.cancel();
    this.draft = undefined;
    this.firstSpeech = undefined;
  }

  private receiptFailure(error: Error) {
    if (!this.callId || (error instanceof ApiError && error.status === 404))
      this.pending = undefined;
    this.suspend(
      'error',
      'Delivery unconfirmed. Nothing was resent. Check any external actions before retrying.',
    );
  }

  private failure = (signal: AbortSignal) => (error: Error) => {
    if (signal.aborted) return;
    const { phase } = this.state;
    if (this.pending && phase === 'starting') return this.receiptFailure(error);
    if (error instanceof ApiError && error.status < 500 && error.status !== 408)
      this.pending = undefined;
    const retry = 'Delivery unconfirmed. Resume voice to check the message without resending it.';
    this.suspend('error', this.pending ? retry : problem(error, phase), needsVoiceSettings(error));
  };

  resume = () => {
    if (this.native) return this.native.mute(false);
    if (this.active) return;
    const issue = checkMicrophone(this.view);
    if (issue) return this.suspend('error', issue);
    this.active = new AbortController();
    const { signal } = this.active;
    this.set('starting');
    void this.start(signal).catch(this.failure(signal));
  };

  private async start(signal: AbortSignal) {
    const mode = this.callId ? 'api' : readVoiceMode();
    if (!mode) return this.suspend('error', voiceModeError, true);

    if (mode === 'native') {
      const native = new NativeCall(
        signal,
        (phase) => {
          if (!signal.aborted && phase !== this.state.phase) this.set(phase);
        },
        () => this.suspend('disconnected', 'Native call disconnected. Resume to start a new call.'),
      );
      this.native = native;
      const { id } = await api.startCall(this.id);
      if (signal.aborted) return this.hangUp(id);
      this.callId = id;
      this.set('starting');
      return native.connect(id);
    }
    const context = new AudioContext({ sampleRate: 48_000 });
    signal.onabort = () => void context.close().catch(() => {});
    const checkAudio = () => {
      if (context.state !== 'running')
        this.suspend('error', 'Audio was interrupted. Resume voice to continue.');
    };
    const resumeAudio = context.resume().then(() => {
      if (signal.aborted) return;
      context.addEventListener('statechange', checkAudio, { signal });
      checkAudio();
    });
    await Promise.all([resumeAudio, this.listen(context, signal)]);
    signal.throwIfAborted();
    if (this.callId) return this.set('listening');

    const { id, decisions } = await api.startCall(this.id);
    if (signal.aborted) return this.hangUp(id);
    this.callId = id;
    this.decisions = decisions;
    this.set('connecting');
  }

  private async listen(context: AudioContext, signal: AbortSignal) {
    if (this.pending) {
      const receipt = await api.voice(this.pending.id, this.pending.key, signal);
      signal.throwIfAborted();
      this.pending = undefined;
      if (receipt.status === 'uncertain') return this.suspend('error', uncertain);
      this.set('starting', receipt.turn_id);
    }
    const failed = (message: string) => {
      if (!signal.aborted) this.suspend('error', message);
    };
    const pauseMs = () => this.draft?.pauseMs ?? maxTurnPause;
    const quiet = (at: number) => {
      this.set('transcribing');
      this.draft?.quiet(at);
    };
    this.realtime = new RealtimeVoice(context, signal, {
      failed,
      pauseMs,
      quiet,
      update: () => this.measureFirstText(),
      append: (text) => this.draft?.append(text),
    });
    await capture(context, signal, {
      realtime: this.realtime,
      canListen: () => !signal.aborted && this.canListen(),
      // Only guard against playback echo while there is audio to interrupt.
      playing: () => this.state.phase === 'speaking',
      speechStart: (at) => {
        this.stopReply(at);
        if (!this.draft) this.firstSpeech = at;
        this.draft ??= this.createDraft(context, signal);
        this.draft.resume();
        this.set('recording');
      },
      failed,
    });
  }

  private measureFirstText() {
    if (this.firstSpeech === undefined) return;
    if (!this.draft?.text && !this.realtime?.input.partial) return;
    metric('first-text', this.firstSpeech, performance.now());
    this.firstSpeech = undefined;
  }

  private createDraft(context: AudioContext, signal: AbortSignal) {
    return new VoiceDraft(
      {
        update: () => {
          this.measureFirstText();
          if (this.draft?.waiting) this.set('listening');
        },
        send: (message, at) => {
          this.discardDraft();
          void this.submit(message, at, context, signal).catch(this.failure(signal));
        },
        fail: (error) => this.suspend('error', problem(error, 'transcribing')),
        ignored: (notice) => {
          this.discardDraft();
          this.set('listening');
          if (notice) this.report?.(notice);
        },
      },
      this.decisions,
    );
  }

  private async submit(message: string, at: number, context: AudioContext, signal: AbortSignal) {
    if (this.view?.dialog || !message) return this.set('listening');
    this.set('sending');
    signal.throwIfAborted();

    const key = crypto.randomUUID();
    const id = this.callId;
    if (!id || !this.realtime) throw new Error('No active call');
    this.pending = { id, key };
    metric('submit', at, performance.now());
    const receipt = await api.voice(id, key, signal, { message });
    signal.throwIfAborted();
    this.pending = undefined;
    this.set('processing', receipt.turn_id);
    const reply = new VoiceReply(
      context,
      signal,
      { id: receipt.turn_id, endedAt: at, realtime: this.realtime.output },
      (phase) => this.set(phase),
    );
    this.reply = reply;
    if (waitingForVoice.some((status) => receipt.status === status)) this.observe(this.view);
    await this.answer(reply, id, key, receipt).catch(this.failure(reply.abort.signal));
  }

  private async answer(reply: VoiceReply, id: string, key: string, receipt: VoiceReceipt) {
    const { signal } = reply.abort;
    let next = receipt;
    while (waitingForVoice.some((status) => next.status === status)) {
      next = await api.voice(id, key, signal, 'wait');
      signal.throwIfAborted();
      if (next.turn_id !== receipt.turn_id) throw new Error('Voice receipt changed');
    }
    if (next.status === 'uncertain') return this.suspend('error', uncertain);
    if (next.status !== 'completed')
      return this.suspend(
        'error',
        'The bot did not finish. Check any external actions before trying again.',
      );
    const text = speakableText(next.reply ?? '');
    if (!this.view?.dialog) await reply.finish(text);
    if (signal.aborted) return;
    this.reply = undefined;
    this.set('listening');
  }
}

export function useLiveVoice(id: string, session: ReturnType<typeof useSession>, visible: boolean) {
  const [state, setState] = useState(off);
  const report = useChatError();
  const [controls] = useState(() => new Voice(id, setState, report));
  const call = useSession(state.callId);
  const view = state.callId ? call.snapshot?.view : undefined;
  const ended = !!state.callId && !!call.snapshot?.metadata?.archived_at;
  const connecting = !!state.callId && call.connection === 'connecting';
  const live = (state.callId ? call : session).connection === 'live';
  useLayoutEffect(() => {
    if (ended) {
      controls.end();
      report?.('The call ended while disconnected. Start a new call to continue.');
      return;
    }
    const sync = () => controls.sync(view, live, visible, connecting);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [view, live, visible, controls, connecting, ended, report]);
  useLayoutEffect(() => {
    window.addEventListener('pagehide', controls.end);
    return () => {
      window.removeEventListener('pagehide', controls.end);
      controls.end();
    };
  }, [controls]);

  const status = callStatus(state, view);
  const open = state.phase !== 'off';
  return { ...state, controls, live, view, open, status, session: call };
}
