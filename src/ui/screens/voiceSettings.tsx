import { ProviderKey } from './providerKey.tsx';
import { SettingsLayout } from './settings.tsx';

export function VoiceSettingsScreen() {
  return (
    <SettingsLayout section="voice">
      <section id="settings-voice">
        <h2 className="mb-3 text-xl font-semibold">Voice</h2>
        <p className="mb-4 max-w-prose text-sm text-muted">
          OpenAI receives your audio and the text of spoken replies. If enabled, your Decisions
          provider uses the transcript to detect when you finish speaking. Matato Pi stores call
          transcripts separately but does not save audio. The bot can read recent chat messages.
          Only the call summary returns to chat.
        </p>
        <ProviderKey label="OpenAI" keyName="OPENAI_API_KEY" sharedWith="Decisions" />
      </section>
    </SettingsLayout>
  );
}
