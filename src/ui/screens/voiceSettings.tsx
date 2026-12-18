import { ProviderKey } from './providerKey.tsx';
import { SettingsLayout } from './settings.tsx';

export function VoiceSettingsScreen() {
  return (
    <SettingsLayout section="voice">
      <section id="settings-voice">
        <h2 className="mb-3 text-xl font-semibold">Voice</h2>
        <p className="mb-4 max-w-prose text-sm text-muted">
          Dictate sends one recording to OpenAI and puts the transcript in your draft. Listen sends
          the selected reply to OpenAI for AI-generated speech. It does not use your microphone.
        </p>
        <p className="mb-4 max-w-prose text-sm text-muted">
          Live calls stream your microphone directly to OpenAI over WebRTC while listening,
          including background audio. Mute or end the call to stop streaming. OpenAI also receives
          the text of spoken replies. The AI voice may not read every word exactly.
        </p>
        <p className="mb-4 max-w-prose text-sm text-muted">
          If enabled, your Decisions provider uses the transcript to detect when you finish
          speaking. Matato Pi stores call transcripts separately but does not save audio. The bot
          can read recent chat messages. Only the call summary returns to chat.
        </p>
        <ProviderKey label="OpenAI" keyName="OPENAI_API_KEY" sharedWith="Decisions" />
      </section>
    </SettingsLayout>
  );
}
