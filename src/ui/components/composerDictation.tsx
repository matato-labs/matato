import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import {
  AudioLines,
  LoaderCircle,
  Square,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Settings,
  VolumeX,
  X,
} from 'lucide-react';

import { Action, ActionLink } from './actions.tsx';
import { BotAvatar } from './botAvatar.tsx';
import type { useLiveVoice } from '../hooks/useLiveVoice.ts';
import { useDictation } from '../hooks/useDictation.ts';

export type LiveVoice = ReturnType<typeof useLiveVoice>;

const states = {
  idle: { label: 'Dictate', icon: Mic, message: 'Dictation sends audio to your speech provider.' },
  requesting: {
    label: 'Waiting for microphone',
    icon: Mic,
    message: 'Waiting for microphone access…',
  },
  recording: {
    label: 'Stop recording',
    icon: Square,
    message: 'Recording · Stops after 2 minutes',
  },
  transcribing: { label: 'Transcribing', icon: LoaderCircle, message: 'Transcribing audio…' },
};

export function DictationAction(props: {
  appendTranscript: (text: string) => void;
  visible?: boolean;
  voice?: LiveVoice;
}) {
  const dictation = useDictation(props.appendTranscript, props.visible ?? true);
  const offer = props.visible !== false && props.voice?.controls.offer;
  const { phase } = dictation;
  const { label, icon, message } = states[phase];
  return (
    <>
      <span className="sr-only" id="dictation-status" role="status">
        {message}
      </span>
      <Action
        label={label}
        icon={icon}
        iconOnly
        appearance={phase === 'recording' ? 'danger' : 'quiet'}
        className="shrink-0 [&>span]:hidden"
        title={message}
        aria-describedby="dictation-status"
        aria-busy={phase === 'requesting' || phase === 'transcribing'}
        onClick={dictation.toggleRecording}
      />
      {phase !== 'idle' && (
        <Action
          label="Cancel dictation"
          icon={X}
          iconOnly
          className="shrink-0 [&>span]:hidden"
          onClick={dictation.cancel}
        />
      )}
      {offer && <Action label="Open live voice" icon={AudioLines} iconOnly onClick={offer} />}
    </>
  );
}

interface CallProps {
  voice: LiveVoice;
  name?: string;
  avatarRef?: string | null;
  children?: ReactNode;
  onEnd: () => void;
}

function CallDuration() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = performance.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((performance.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const minutes = Math.floor(seconds / 60);
  const pad = (value: number) => String(value).padStart(2, '0');

  return (
    <span role="timer" aria-label="Call duration" className="text-muted tabular-nums">
      {pad(minutes)}:{pad(seconds % 60)}
    </span>
  );
}

function CallConsent({ live }: Pick<LiveVoice, 'live'>) {
  return (
    <div id="voice-details" className="mx-auto mt-5 max-w-sm space-y-3 text-pretty text-muted">
      <p>
        This call is separate from your chat. The bot can read your recent chat messages. Only a
        summary goes back to the chat. Matato Pi stores the call transcript separately.
      </p>
      <p>
        OpenAI receives your audio and the text of spoken replies. If enabled, your decision
        provider checks the transcript to detect when you finish speaking. Matato Pi does not save
        recordings.
      </p>
      {!live && (
        <p role="status" className="text-warning">
          Waiting for a connection…
        </p>
      )}
    </div>
  );
}

function CallHints({ phase, view, notice }: Pick<LiveVoice, 'phase' | 'view' | 'notice'>) {
  return (
    <>
      {notice && <p className={phase === 'error' ? 'text-error' : 'text-muted'}>{notice}</p>}
      {view?.dialog && <p className="text-muted">Speech does not answer this request.</p>}
      {phase === 'speaking' && <p className="text-muted">Speak to interrupt the audio.</p>}
      {view?.tool_running && <p className="text-muted">Muting does not stop the running tool.</p>}
    </>
  );
}

function CallStatus({ phase, notice, live, status, view, transcript }: LiveVoice) {
  const active = phase === 'recording' || phase === 'speaking';
  const restored = phase === 'disconnected' && live;

  return (
    <div id="voice-details" className="mt-3 min-h-20 space-y-2">
      <div role="status" className="space-y-2">
        <p className="flex items-center justify-center gap-2 text-base font-semibold">
          {active && (
            <AudioLines aria-hidden size={20} className="text-primary motion-safe:animate-pulse" />
          )}
          {restored ? 'Connection restored. Resume voice to continue.' : status}
        </p>
        <CallHints phase={phase} notice={notice} view={view} />
      </div>
      {transcript && (
        <div
          aria-live="polite"
          className="flex max-h-24 flex-col justify-end overflow-hidden text-base"
        >
          <p className="shrink-0">{transcript}</p>
        </div>
      )}
      {phase === 'error' && (
        <ActionLink label="Voice settings" icon={Settings} to="/settings/voice" />
      )}
    </div>
  );
}

const control = 'rounded-full! min-h-12 max-[900px]:size-14! max-[900px]:[&_svg]:size-6';
const quietControl = `${control} bg-base-content/8! text-base-content! enabled:hover:bg-base-content/15!`;

function micAction({ phase, controls, live }: LiveVoice) {
  if (phase === 'consent')
    return {
      label: 'Start voice',
      icon: Phone,
      disabled: !live,
      onClick: controls.resume,
      'aria-describedby': 'voice-details',
    };
  if (['muted', 'disconnected', 'error'].includes(phase))
    return { label: 'Resume voice', icon: Mic, disabled: !live, onClick: controls.resume };
  return { label: 'Mute voice', icon: MicOff, onClick: controls.mute };
}

function CallControls({ voice, onEnd }: Pick<CallProps, 'voice' | 'onEnd'>) {
  const mic = useRef<HTMLButtonElement>(null);
  const { phase, controls } = voice;
  const consent = phase === 'consent';
  const action = micAction(voice);
  const mute = action.onClick === controls.mute;

  function stopReply() {
    mic.current?.focus();
    controls.stopReply();
  }

  return (
    <div className="flex shrink-0 items-center justify-center gap-3 px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] max-[900px]:gap-6">
      <Action
        ref={mic}
        {...action}
        appearance={mute ? 'quiet' : 'primary'}
        className={mute ? quietControl : control}
      />
      {!consent && (
        <Action
          label="Stop reply audio"
          icon={VolumeX}
          className={quietControl}
          disabled={!['processing', 'speaking'].includes(phase)}
          onClick={stopReply}
        />
      )}
      <Action
        label={consent ? 'Cancel voice' : 'End voice'}
        icon={consent ? X : PhoneOff}
        className={
          consent ? quietControl : `${control} bg-error! text-base-300! hover:bg-error/90!`
        }
        onClick={onEnd}
      />
    </div>
  );
}

/** Keep the written draft mounted but out of the call's focus and reading order. */
export function VoiceCall({ voice, name, avatarRef, children, onEnd }: CallProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const bot = name || 'Pi';
  const consent = voice.phase === 'consent';

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  function end() {
    dialog.current?.close();
    voice.controls.end();
    onEnd();
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Live voice"
      aria-describedby="voice-name"
      className="fixed inset-0 m-auto h-[min(34rem,calc(100dvh-3rem))] max-h-none w-full max-w-[30rem] flex-col overflow-hidden rounded-3xl bg-base-300 text-base-content wrap-anywhere shadow-xl backdrop:bg-black/40 open:flex max-[900px]:h-[var(--workspace-height,100dvh)] max-[900px]:max-w-none max-[900px]:rounded-none"
      onCancel={(event) => {
        event.preventDefault();
        end();
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        <div className="my-auto shrink-0 px-6 pt-6 pb-3 text-center">
          <BotAvatar
            agent={{ name: bot, avatar_ref: avatarRef ?? null }}
            className={voice.view?.dialog ? 'size-16' : 'size-[clamp(6rem,20dvh,10rem)]'}
          />
          <h1 id="voice-name" className="mt-2 text-balance">
            {consent ? `Call ${bot}?` : bot}
          </h1>
          {consent ? (
            <CallConsent live={voice.live} />
          ) : (
            <>
              {voice.callId && <CallDuration key={voice.callId} />}
              <CallStatus {...voice} />
            </>
          )}
        </div>
        {!consent && children}
      </div>
      <CallControls voice={voice} onEnd={end} />
    </dialog>
  );
}
