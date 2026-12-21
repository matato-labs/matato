import { voiceLimit } from '../shared/speech.ts';

export const correctionModel = 'gpt-6-luna';

type Event = {
  type: string;
  message?: {
    role: string;
    provider: string;
    model: string;
    stopReason: string;
    content: Array<{ type: string; text?: string }>;
  };
};

export function transcriptCorrection(line: string, original: string) {
  const { type, message }: Event = JSON.parse(line);
  if (type !== 'message_end' || message?.role !== 'assistant') return;
  if (
    message.provider !== 'openai-codex' ||
    message.model !== correctionModel ||
    message.stopReason !== 'stop'
  )
    return original;

  const content = message.content.filter((block) => block.type === 'text');
  if (content.length !== 1 || !content[0].text) return original;
  return parseTranscript(content[0].text, original);
}

function parseTranscript(json: string, original: string) {
  try {
    const result: { transcript?: string } = JSON.parse(json);
    const text = result.transcript?.trim();
    return text && text.length <= voiceLimit ? text : original;
  } catch {
    return original;
  }
}
