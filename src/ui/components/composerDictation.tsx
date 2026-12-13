import { useRef } from 'react';

import { LoaderCircle, Mic, Square, X } from 'lucide-react';
import { AudioLines, MicOff, PhoneOff, Settings, VolumeX } from 'lucide-react';

import type { useLiveVoice } from '../hooks/useLiveVoice.ts';
import { useDictation } from '../hooks/useDictation.ts';
import { Action, ActionLink } from './actions.tsx';
import { activeStatus } from './transcript.tsx';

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

function botStatus({ view }: LiveVoice) {
  if (view?.dialog)
    return 'Bot needs a response. Use the controls above. Speech does not answer this request.';
  if (view?.tool_running) return 'A bot tool is running. Voice controls do not stop it.';
  if (view && activeStatus(view.status)) return 'Bot turn active. Voice controls do not stop it.';
  if (view?.status === 'interrupted')
    return 'The previous bot turn was interrupted. Actions may already have run.';
}

function VoiceDetails(props: LiveVoice) {
  const { phase, notice, live, status } = props;
  if (phase === 'consent')
    return (
      <p id="voice-details" className="mb-2 text-muted">
        OpenAI transcribes your speech as you talk and reads bot replies aloud. Replies can start
        before the bot finishes writing. Pause to send your message to the chat. Matato Pi does not
        save recordings.
      </p>
    );
  return (
    <div id="voice-details" role="status">
      <p className="mb-1 text-muted">{status}</p>
      {props.transcript && (
        <div className="mb-2 flex max-h-15 flex-col justify-end overflow-hidden">
          <p className="shrink-0">{props.transcript}</p>
        </div>
      )}
      <div className="sr-only">
        {phase === 'disconnected' && live && <p>Connection restored. Resume voice to continue.</p>}
        <p>{botStatus(props)}</p>
      </div>
      {notice && (
        <p className={phase === 'error' ? 'mb-2 text-error' : 'mb-2 text-muted'}>{notice}</p>
      )}
    </div>
  );
}

function microphone({ phase, controls, live }: LiveVoice) {
  if (!['consent', 'muted', 'disconnected', 'error'].includes(phase))
    return { label: 'Mute voice', icon: MicOff, onClick: controls.mute };
  const label = phase === 'consent' ? 'Start voice' : 'Resume voice';
  const appearance = 'primary' as const;
  return { label, icon: Mic, appearance, disabled: !live, onClick: controls.resume };
}

export function VoicePanel(props: LiveVoice & { onEnd: () => void }) {
  const { phase, controls, onEnd } = props;
  const consent = phase === 'consent';
  const label = consent ? 'Cancel voice' : 'End voice';
  const mic = useRef<HTMLButtonElement>(null);

  function stop() {
    mic.current?.focus();
    controls.stopReply();
  }

  function end() {
    controls.end();
    onEnd();
  }

  return (
    <section aria-label="Live voice" className="mb-2 text-sm wrap-anywhere">
      <VoiceDetails {...props} />
      <div className="flex w-full flex-wrap items-center justify-end gap-1 rounded-lg bg-base-200 p-1">
        <Action {...microphone(props)} ref={mic} autoFocus aria-describedby="voice-details" />
        {(phase === 'processing' || phase === 'speaking') && (
          <Action label="Stop reply audio" icon={VolumeX} onClick={stop} />
        )}
        {phase === 'error' && (
          <ActionLink label="Voice settings" icon={Settings} to="/settings/voice" />
        )}
        <Action label={label} icon={consent ? X : PhoneOff} onClick={end} />
      </div>
    </section>
  );
}
