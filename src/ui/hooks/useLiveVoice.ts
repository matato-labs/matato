import { useLayoutEffect, useState } from 'react';

import { waitingForVoice, type VoiceReceipt } from '../../shared/speech.ts';
import { speakableText } from '../../shared/speakableText.ts';
import { api } from '../api.ts';
import { ApiError } from '../apiRequest.ts';
import type { SessionView } from '../apiTypes.ts';
import { maxTurnPause, VoiceDraft, VoiceLimitError } from './voiceDraft.ts';
import type { useSession } from './useSession.ts';
import { capture } from './voiceMicrophone.ts';
import { VoiceReply } from './voicePlayback.ts';

const labels = {
  off: '',
  consent: '',
  starting: 'Starting microphone…',
  listening: 'Listening',
  recording: 'Listening to your message…',
  transcribing: 'Finishing transcription…',
  sending: 'Sending message…',
  processing: 'Processing · Speak to interrupt audio',
  speaking: 'Speaking',
  muted: 'Muted · Microphone and audio off',
  disconnected: 'Disconnected · Microphone and audio off',
  error: 'Voice paused · Microphone and audio off',
};

type Phase = keyof typeof labels;
type State = { phase: Phase; notice: string; turnId?: string; transcript?: string };
const off: State = { phase: 'off', notice: '' };
const interrupted = 'Turn interrupted. Review the conversation before continuing with text.';
const uncertain = 'Turn outcome uncertain. Review the conversation before continuing with text.';

function pause(view?: SessionView, turnId?: string) {
  if (view?.dialog) return 'Listening paused';
  if (view?.status === 'interrupted') return 'Listening paused · Review the interrupted turn';
  if (view?.queued_turns?.some((turn) => turn.id === turnId))
    return 'Processing · Voice message queued';
}

function problem(error: Error, phase: Phase) {
  if (error instanceof ApiError || error instanceof VoiceLimitError) return error.message;
  if (['NotAllowedError', 'SecurityError'].includes(error?.name))
    return 'Microphone access was denied. Allow access, then resume voice or keep typing.';
  if (error?.name === 'NotFoundError') return 'No microphone found. Connect one and resume voice.';
  if (phase === 'starting') return 'Check your audio device and microphone permissions.';
  if (phase === 'transcribing') return 'Transcription failed. Check Settings → Voice.';
  return 'Could not read or play the reply. Check the conversation and resume voice.';
}

function checkMicrophone(view?: SessionView) {
  if (view?.status === 'interrupted') return interrupted;
  const audio = window.AudioContext && window.AudioWorkletNode;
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
  private pending?: string;

  constructor(
    private id: string,
    private publish: (state: State) => void,
  ) {}

  private set(phase: Phase, notice = '', turnId = this.state.turnId) {
    this.state = phase === 'off' ? off : { phase, notice, turnId, transcript: this.draft?.text };
    this.publish(this.state);
  }

  private suspend(phase: Phase, notice = '') {
    this.reply?.stop();
    this.reply = undefined;
    this.discardDraft();
    this.active?.abort();
    this.active = undefined;
    this.set(phase, notice);
  }

  end = () => this.suspend('off');
  offer = () => this.set('consent');
  mute = () =>
    this.suspend('muted', this.pending ? 'Resume to check whether the last message was sent.' : '');

  stopReply = (at = performance.now()) => {
    if (!this.reply) return;
    this.reply.stop(at);
    this.reply = undefined;
    this.set('listening', 'Reply audio stopped. Bot turns and tool actions are not canceled.');
  };

  sync(view: SessionView | undefined, live: boolean, visible: boolean) {
    this.view = view;
    if (this.state.phase === 'off') return;
    if (!visible || document.hidden) return this.end();
    if (!live && (this.active || this.state.phase === 'error'))
      return this.suspend('disconnected', 'No messages will be resent or replayed.');
    if (this.active) this.observe(view);
  }

  private observe(view?: SessionView) {
    if (view?.status === 'interrupted') return this.suspend('error', interrupted);
    if (this.draft && pause(view, this.state.turnId)) {
      this.discardDraft();
      this.set('listening', 'Voice message not sent. Listening paused.');
    }
    const reply = this.reply;
    if (!reply || !view) return;
    if (view.dialog && reply.final) return this.stopReply();
    reply.preview(view, this.failure(reply.abort.signal));
  }

  private discardDraft() {
    this.draft?.cancel();
    this.draft = undefined;
  }

  private receiptFailure(error: Error) {
    if (error instanceof ApiError && error.status === 404) this.pending = undefined;
    this.suspend('error', 'Delivery unconfirmed. Nothing was resent. Check the chat.');
  }

  private failure = (signal: AbortSignal) => (error: Error) => {
    if (signal.aborted) return;
    const { phase } = this.state;
    if (this.pending && phase === 'starting') return this.receiptFailure(error);
    if (error instanceof ApiError && error.status < 500 && error.status !== 408)
      this.pending = undefined;
    const retry = 'Delivery unconfirmed. Resume voice to check the message without resending it.';
    this.suspend('error', this.pending ? retry : problem(error, phase));
  };

  resume = () => {
    if (this.active) return;
    const issue = checkMicrophone(this.view);
    if (issue) return this.suspend('error', issue);
    this.active = new AbortController();
    const { signal } = this.active;
    this.set('starting');
    void this.start(signal).catch(this.failure(signal));
  };

  private async start(signal: AbortSignal) {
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
    if (!signal.aborted) this.set('listening', this.state.notice);
  }

  private async listen(context: AudioContext, signal: AbortSignal) {
    if (this.pending) {
      const receipt = await api.voice(this.id, this.pending, signal);
      signal.throwIfAborted();
      this.pending = undefined;
      if (receipt.status === 'uncertain') return this.suspend('error', uncertain);
      this.set('starting', 'Voice message found. No audio will replay.', receipt.turn_id);
    }
    await capture(context, signal, {
      canListen: () =>
        !signal.aborted &&
        !['starting', 'sending'].includes(this.state.phase) &&
        !pause(this.view, this.state.turnId),
      // Only guard against playback echo while there is audio to interrupt.
      playing: () => this.state.phase === 'speaking',
      pauseMs: () => this.draft?.pauseMs ?? maxTurnPause,
      speechStart: (at) => {
        this.stopReply(at);
        this.draft ??= this.createDraft(context, signal);
        this.draft.resume();
        this.set('recording');
      },
      segment: (audio) => this.draft?.segment(audio),
      quiet: (at) => {
        this.set('transcribing');
        this.draft?.quiet(at);
      },
      failed: (message) => {
        if (!signal.aborted) this.suspend('error', message);
      },
    });
  }

  private createDraft(context: AudioContext, signal: AbortSignal) {
    return new VoiceDraft(
      () => this.set(this.state.phase),
      (message, at) => {
        this.discardDraft();
        void this.submit(message, at, context, signal).catch(this.failure(signal));
      },
      (error) => this.suspend('error', problem(error, 'transcribing')),
    );
  }

  private async submit(message: string, at: number, context: AudioContext, signal: AbortSignal) {
    if (this.view?.dialog) return this.set('listening', 'Not sent. Answer the request first.');
    if (!message) return this.set('listening', 'No speech recognized. Try speaking again.');
    this.set('sending');

    const key = crypto.randomUUID();
    this.pending = key;
    const receipt = await api.voice(this.id, key, signal, { message });
    signal.throwIfAborted();
    this.pending = undefined;
    this.set('processing', '', receipt.turn_id);
    const reply = new VoiceReply(context, signal, { id: receipt.turn_id, endedAt: at }, (phase) =>
      this.set(phase),
    );
    this.reply = reply;
    if (waitingForVoice.some((status) => receipt.status === status)) this.observe(this.view);
    await this.answer(reply, key, receipt).catch(this.failure(reply.abort.signal));
  }

  private async answer(reply: VoiceReply, key: string, receipt: VoiceReceipt) {
    const { signal } = reply.abort;
    let next = receipt;
    while (waitingForVoice.some((status) => next.status === status)) {
      next = await api.voice(this.id, key, signal, 'wait');
      signal.throwIfAborted();
      if (next.turn_id !== receipt.turn_id) throw new Error('Voice receipt changed');
    }
    if (next.status === 'uncertain') return this.suspend('error', uncertain);
    if (next.status !== 'completed')
      return this.suspend('error', 'Turn unfinished. Check the chat before trying again.');
    const text = speakableText(next.reply ?? '');
    if (!this.view?.dialog) await reply.finish(text);
    if (signal.aborted) return;
    this.reply = undefined;
    this.set('listening');
  }
}

export function useLiveVoice(id: string, session: ReturnType<typeof useSession>, visible: boolean) {
  const [state, setState] = useState(off);
  const [controls] = useState(() => new Voice(id, setState));
  const view = session.snapshot?.view;
  const live = session.connection === 'live';
  useLayoutEffect(() => {
    const sync = () => controls.sync(view, live, visible);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [view, live, visible, controls]);
  useLayoutEffect(() => {
    window.addEventListener('pagehide', controls.end);
    return () => {
      window.removeEventListener('pagehide', controls.end);
      controls.end();
    };
  }, [controls]);

  const { phase, turnId } = state;
  const paused = ['listening', 'processing'].includes(phase) && pause(view, turnId);
  const status = paused || labels[phase];
  const open = phase !== 'off';
  return { ...state, controls, live, view, open, status };
}
