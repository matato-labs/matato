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

export function piCorrection(line: string, original: string) {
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

  return parseText(block.text, original);
}

type CodexEvent = {
  type: string;
  item?: { type: string; text?: string };
};

function codexAnswer(item: CodexEvent['item']) {
  if (item?.type !== 'agent_message' || typeof item.text !== 'string') return;
  return item.text;
}

/** Codex may emit intermediate messages before a turn fails. */
export function codexCorrection() {
  let answer: string | undefined;

  return (line: string, original: string) => {
    const { type, item }: CodexEvent = JSON.parse(line);
    if (type === 'turn.failed' || type === 'error') return original;
    if (type === 'turn.completed') return parseText(answer, original);
    if (type !== 'item.completed' || item?.type === 'reasoning') return;
    if (answer !== undefined) return original;

    answer = codexAnswer(item);
    if (answer === undefined) return original;
  };
}

function parseText(textValue: string | undefined, original: string) {
  if (!textValue) return original;

  const result: { transcript?: string } = JSON.parse(textValue);
  if (typeof result?.transcript !== 'string' || Object.keys(result).length !== 1) return original;

  const text = result.transcript.trim();
  return text && text.length <= voiceLimit ? text : original;
}
