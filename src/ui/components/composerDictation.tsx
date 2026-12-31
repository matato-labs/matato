import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import {
  AudioLines,
  MessageCircleMore,
  Settings,
  LoaderCircle,
  Square,
  Mic,
  MicOff,
  PhoneOff,
  VolumeX,
  X,
} from 'lucide-react';

import { Action } from './actions.tsx';
import { useChatErrorTarget } from './chatError.tsx';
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
      {props.visible !== false && props.voice && (
        <Action
          label="Start voice call"
          icon={AudioLines}
          iconOnly
          disabled={!props.voice.live}
          onClick={props.voice.controls.resume}
        />
      )}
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

function ActivityBadge({ status }: Pick<LiveVoice, 'status'>) {
  if (status !== 'Thinking' && status !== 'Working') return null;

  return (
    <span
      aria-hidden="true"
      className="absolute -right-[8%] top-0 grid aspect-square w-1/3 place-items-center rounded-full bg-primary/10 text-primary outline-4 outline-base-300"
    >
      {status === 'Thinking' ? (
        <MessageCircleMore className="size-3/5 motion-safe:animate-pulse" />
      ) : (
        <Settings className="size-3/5 motion-safe:animate-[spin_4s_linear_infinite]" />
      )}
    </span>
  );
}

function CallStatus({ phase, status }: LiveVoice) {
  const active = ['recording', 'speaking', 'speakingWhileMuted'].includes(phase);

  return (
    <p
      role="status"
      className="mt-3 flex items-center justify-center gap-2 text-base font-semibold"
    >
      {active && (
        <AudioLines aria-hidden size={20} className="text-primary motion-safe:animate-pulse" />
      )}
      {status}
    </p>
  );
}

const control = 'rounded-full! min-h-12 max-[900px]:size-14! max-[900px]:[&_svg]:size-6';
const quietControl = `${control} bg-base-content/8! text-base-content! enabled:hover:bg-base-content/15!`;

function micAction({ phase, controls, live }: LiveVoice) {
  if (['muted', 'speakingWhileMuted', 'disconnected', 'error'].includes(phase))
    return { label: 'Resume voice', icon: Mic, disabled: !live, onClick: controls.resume };
  return { label: 'Mute voice', icon: MicOff, onClick: controls.mute };
}

function CallControls({ voice, onEnd }: Pick<CallProps, 'voice' | 'onEnd'>) {
  const mic = useRef<HTMLButtonElement>(null);
  const { phase, controls } = voice;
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
      <Action
        label="Stop reply audio"
        icon={VolumeX}
        className={quietControl}
        disabled={!['processing', 'speaking', 'speakingWhileMuted'].includes(phase)}
        onClick={stopReply}
      />
      <Action
        label="End voice"
        icon={PhoneOff}
        className={`${control} bg-error! text-base-300! hover:bg-error/90!`}
        onClick={onEnd}
      />
    </div>
  );
}

/** Keep the written draft mounted but out of the call's focus and reading order. */
export function VoiceCall({ voice, name, avatarRef, children, onEnd }: CallProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const bot = name || 'bot';
  const setAlertTarget = useChatErrorTarget();

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    setAlertTarget?.(node);
    return () => {
      setAlertTarget?.(null);
      node.close();
    };
  }, [setAlertTarget]);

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
          <span className="relative inline-flex">
            <BotAvatar
              agent={{ name: bot, avatar_ref: avatarRef ?? null }}
              className={voice.view?.dialog ? 'size-16' : 'size-[clamp(6rem,20dvh,10rem)]'}
            />
            <ActivityBadge status={voice.status} />
          </span>
          <h1 id="voice-name" className="mt-2 text-balance">
            {bot}
          </h1>
          {voice.callId && <CallDuration key={voice.callId} />}
          <CallStatus {...voice} />
        </div>
        {children}
      </div>
      <CallControls voice={voice} onEnd={end} />
    </dialog>
  );
}
