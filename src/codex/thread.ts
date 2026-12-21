import { randomUUID } from 'node:crypto';

import type { Message, RuntimeStart } from '../domain/sessions/index.ts';
import type { HarnessOptions } from '../harness/options.ts';
import type { transcriptWriter } from '../storage/transcriptWriter.ts';
import { systemPrompt } from '../prompt.ts';
import type { CodexClient, JsonObject, JsonValue } from './client.ts';

export function identifier(value: JsonValue): string {
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.id !== 'string')
    throw new Error('Invalid Codex identifier');
  return value.id;
}

function historyItem(message: Message): Array<JsonObject> {
  const { role, content } = message;
  if (role !== 'user' && role !== 'assistant') return [];
  const text =
    typeof content === 'string'
      ? content
      : content?.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');
  if (!text) return [];
  const type = role === 'user' ? 'input_text' : 'output_text';
  return [{ type: 'message', role, content: [{ type, text }] }];
}

function bridgeConfig(url: string, sessionId: string) {
  return {
    shell_environment_policy: { exclude: ['MATATO_BRIDGE_TOKEN'] },
    mcp_servers: {
      matato: {
        url: new URL('/api/internal/mcp', url).href,
        bearer_token_env_var: 'MATATO_BRIDGE_TOKEN',
        http_headers: { 'x-matato-session': sessionId, 'x-matato-client': randomUUID() },
        required: true,
      },
    },
  };
}

/** Keep history in Matato, not in a second account-wide persistent Codex thread. */
export async function openThread(
  client: CodexClient,
  options: HarnessOptions,
  start: RuntimeStart,
  transcript: ReturnType<typeof transcriptWriter>,
) {
  const { workingDirectory, databasePath, memoryDirectory } = options;
  const url = options.baseUrl?.();
  const developerInstructions = systemPrompt({
    workingDirectory,
    databasePath,
    timezone: options.timezone?.(),
    memoryEnabled: Boolean(memoryDirectory),
    identity: start.identity,
    profile: start.profile,
  });
  const result = await client.request('thread/start', {
    cwd: workingDirectory,
    ephemeral: true,
    approvalPolicy: 'never',
    sandbox: 'danger-full-access',
    developerInstructions,
    ...(url && options.bridge ? { config: bridgeConfig(url, start.session.id) } : {}),
    ...(start.model ? { model: start.model.replace(/^(?:openai-)?codex\//, '') } : {}),
  });
  const threadId = identifier(result.thread);
  const items = transcript.flatMapMessages(historyItem);
  if (items.length) await client.request('thread/inject_items', { threadId, items });
  if (typeof result.model !== 'string') throw new Error('Missing Codex model');
  return { threadId, model: result.model };
}
