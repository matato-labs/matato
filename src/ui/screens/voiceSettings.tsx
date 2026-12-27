import { useState } from 'react';

import { Feedback } from '../components/common.tsx';
import { readVoiceMode, voiceModeError, voiceModeKey } from '../hooks/nativeVoice.ts';
import { ProviderKey } from './providerKey.tsx';
import { SettingsLayout } from './settings.tsx';

export function VoiceSettingsScreen() {
  const [selected, setSelected] = useState(readVoiceMode);
  const [error, setError] = useState<string>();

  function select(mode: 'api' | 'native') {
    try {
      window.localStorage.setItem(voiceModeKey, mode);
      setSelected(mode);
      setError(undefined);
    } catch {
      setSelected(readVoiceMode());
      setError('Could not save the live call mode. Check browser storage and try again.');
    }
  }

  return (
    <SettingsLayout section="voice">
      <section id="settings-voice">
        <h2 className="mb-3 text-xl font-semibold">Voice</h2>
        <fieldset>
          <legend className="font-medium">Live calls on this device</legend>
          {(['api', 'native'] as const).map((mode) => (
            <label key={mode} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="radio"
                className="radio radio-primary radio-sm"
                name="voice-mode"
                value={mode}
                checked={selected === mode}
                onChange={() => select(mode)}
              />
              {mode === 'native' ? 'Native Voice (Codex, experimental)' : 'OpenAI Realtime API'}
            </label>
          ))}
        </fieldset>
        <Feedback error={error ?? (selected ? undefined : voiceModeError)} />
        <p className="mt-2 mb-6 text-sm text-muted">
          Native Voice uses the host’s Codex ChatGPT login and plan allowance. Muting keeps the call
          connected. API calls, dictation and read-aloud use the OpenAI key below.
        </p>
        <ProviderKey label="OpenAI" keyName="OPENAI_API_KEY" sharedWith="Decisions" />
      </section>
    </SettingsLayout>
  );
}
