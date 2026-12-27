import { nativeEnabled, voiceModeKey } from '../hooks/nativeVoice.ts';
import { ProviderKey } from './providerKey.tsx';
import { SettingsLayout } from './settings.tsx';

export function VoiceSettingsScreen() {
  return (
    <SettingsLayout section="voice">
      <section id="settings-voice">
        <h2 className="mb-3 text-xl font-semibold">Voice</h2>
        <label className="mb-2 block" htmlFor="voice-mode">
          Live calls on this device
        </label>
        <select
          id="voice-mode"
          className="select select-bordered w-full"
          defaultValue={nativeEnabled() ? 'native' : 'api'}
          onChange={(event) => window.localStorage.setItem(voiceModeKey, event.target.value)}
        >
          <option value="api">OpenAI Realtime API</option>
          <option value="native">Native Voice (Codex, experimental)</option>
        </select>
        <p className="mt-2 mb-6 text-sm text-muted">
          Native Voice uses the host’s Codex ChatGPT login and plan allowance. Muting keeps the call
          connected. API calls, dictation and read-aloud use the OpenAI key below.
        </p>
        <ProviderKey label="OpenAI" keyName="OPENAI_API_KEY" sharedWith="Decisions" />
      </section>
    </SettingsLayout>
  );
}
