import type { SessionsService } from './service.ts';
import type { Turn } from './types.ts';

const source = (id: string, key: string) => `web:voice:${id}:${key}`;

export function isVoiceTurn(turn: Turn) {
  return turn.source_kind === 'web' && turn.source_key.startsWith(source(turn.session_id, ''));
}

export function voicePrompts(service: SessionsService) {
  const findVoicePrompt = (id: string, key: string) => service.repo.bySource(source(id, key));

  function submitVoicePrompt(id: string, key: string, message: string) {
    const existing = findVoicePrompt(id, key);
    if (existing) return existing.input.message === message ? existing : 'Voice message ID in use.';

    if (service.runtimes.get(id)?.view.dialog)
      return 'Voice message not sent. Respond to the pending request first.';
    if (service.repo.uncertainAdmission(id))
      return 'The previous turn has an uncertain outcome. Review the conversation before continuing with text.';

    const issue = callIssue(service, id);
    if (issue) return issue;
    const pending = service.repo.pendingTurns(id);
    if (pending.some((t) => t.status === 'queued' && isVoiceTurn(t)))
      return 'A voice message is already queued. Wait for the bot to take it.';

    return service.submitTurn(id, source(id, key), 'web', { message });
  }

  return { findVoicePrompt, submitVoicePrompt };
}

function callIssue(service: SessionsService, id: string) {
  const call = service.repo.call(id);
  if (!call || call.endedAt) return 'Start a live call before sending speech.';

  if (call.nativeSpeech || service.runtimes.get(id)?.process.nativeVoice?.active)
    return 'Native voice already connected.';
}
