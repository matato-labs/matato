import { useEffectEvent, useLayoutEffect, useState } from 'react';

import { VoiceConversation, voiceOff, type VoiceView } from './voiceConversation.ts';

/** The enclosing conversation is keyed by session ID. */
export function useLiveVoice(
  id: string,
  view: VoiceView | undefined,
  live: boolean,
  visible: boolean,
) {
  const [state, setState] = useState(voiceOff);
  const [voice] = useState(() => new VoiceConversation(id, setState));

  const sync = useEffectEvent(() => voice.sync(view, live, visible && !document.hidden));
  useLayoutEffect(() => sync(), [view, live, visible]);

  useLayoutEffect(() => {
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);
    window.addEventListener('pagehide', voice.end);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pageshow', sync);
      window.removeEventListener('pagehide', voice.end);
      voice.dispose();
    };
  }, [voice]);

  return {
    offer: window.desktop ? undefined : voice.offer,
    panel: state.phase === 'off' ? undefined : { state, voice, live },
  };
}
