import { voiceLimit } from '../shared/speech.ts';

export const correctionModel = 'gpt-6-luna';

type ContentBlock = { type: string; text?: string };

type Event = {
  type: string;
  message?: {
    role: string;
    provider: string;
    model: string;
    stopReason: string;
    content: Array<ContentBlock>;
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

  return parseTranscript(message.content, original);
}

function parseTranscript(blocks: Array<ContentBlock>, original: string) {
  const content = blocks.filter((block) => block.type !== 'thinking');
  if (content.length !== 1) return original;

  const block = content[0];
  if (block.type !== 'text' || typeof block.text !== 'string') return original;

  const result: { transcript?: string } = JSON.parse(block.text);
  if (typeof result?.transcript !== 'string' || Object.keys(result).length !== 1) return original;

  const text = result.transcript.trim();
  return text && text.length <= voiceLimit ? text : original;
}
