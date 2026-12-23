import type { TObject } from 'typebox';

import type { JsonObject } from '../../domain/sessions/index.ts';
import type { applicationPaths } from '../paths.ts';

export type ActionMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export type McpContext = {
  redact(text: string): string;
  paths: Pick<ReturnType<typeof applicationPaths>, 'memory' | 'workspace' | 'data'>;
  agentId: number;
  signal: AbortSignal;
  requestId: string;
  request(method: ActionMethod, path: string, body?: JsonObject): Promise<Response>;
};

export type McpResult = {
  content: Array<
    { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }
  >;
  isError?: boolean;
};

export type McpTool = {
  name: string;
  label: string;
  description: string;
  parameters: TObject;
  execute(args: JsonObject, context: McpContext): Promise<McpResult>;
};

export function message(text: string, isError = false): McpResult {
  return { content: [{ type: 'text', text }], isError };
}
