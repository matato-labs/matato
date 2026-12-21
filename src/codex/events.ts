import type { ContentBlock, PiEvent, ToolResult } from '../domain/sessions/index.ts';
import type { JsonObject, JsonValue } from './client.ts';

type Tool = { name: string; args: JsonValue; output: string };

function object(value: JsonValue | undefined): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function text(value: JsonValue | undefined): string {
  return typeof value === 'string' ? value : '';
}

function tokens(value: JsonValue | undefined): number {
  return typeof value === 'number' && value > 0 ? value : 0;
}

function usage(last: JsonObject): JsonObject {
  const cacheRead = tokens(last.cachedInputTokens);
  const cacheWrite = tokens(last.cacheWriteInputTokens);

  return {
    input: Math.max(0, tokens(last.inputTokens) - cacheRead - cacheWrite),
    cacheRead,
    cacheWrite,
    output: tokens(last.outputTokens),
    totalTokens: tokens(last.totalTokens),
  };
}

function toolFor(item: JsonObject): Tool | undefined {
  switch (item.type) {
    case 'commandExecution':
      return {
        name: 'bash',
        args: { command: text(item.command), cwd: text(item.cwd) },
        output: '',
      };
    case 'fileChange':
      return { name: 'edit', args: { changes: item.changes ?? [] }, output: '' };
    case 'webSearch':
      return { name: 'webSearch', args: { query: text(item.query) }, output: '' };
    case 'mcpToolCall':
    case 'dynamicToolCall':
    case 'collabAgentToolCall':
      return { name: text(item.tool), args: item.arguments ?? item.prompt ?? {}, output: '' };
    default:
      return undefined;
  }
}

function toolFailed(item: JsonObject): boolean {
  return (
    item.status === 'failed' ||
    item.status === 'declined' ||
    item.success === false ||
    (typeof item.exitCode === 'number' && item.exitCode !== 0)
  );
}

function result(output: string): ToolResult {
  return { content: [{ type: 'text', text: output }] };
}

function toolOutput(item: JsonObject, fallback: string): string {
  const data = item.result ?? item.contentItems ?? item.agentsStates ?? item.action;

  return (
    text(object(item.error).message) ||
    text(item.aggregatedOutput) ||
    (data != null ? JSON.stringify(data) : fallback || text(item.status))
  );
}

/** Translate one Codex turn into Pi messages and lifecycle events. */
export class CodexEvents {
  private readonly tools = new Map<string, Tool>();
  private readonly messages = new Map<string, string>();
  private reported?: JsonObject;
  private settled = false;

  constructor(
    private readonly emit: (event: PiEvent) => void,
    private readonly redact: (message: string) => string = (message) => message,
  ) {}

  /** Translate a notification, ignoring unrelated app-server activity. */
  notify(method: string, params: JsonObject): void {
    if (this.settled) return;

    if (method.startsWith('item/')) return this.itemNotification(method, params);

    switch (method) {
      case 'thread/tokenUsage/updated':
        this.reported = usage(object(object(params.tokenUsage).last));
        break;
      case 'error':
        if (!params.willRetry) this.fail(text(object(params.error).message) || 'Codex turn failed');
        break;
      case 'turn/completed':
        this.complete(object(params.turn));
        break;
    }
  }

  private itemNotification(method: string, params: JsonObject): void {
    switch (method) {
      case 'item/agentMessage/delta':
        this.assistant(text(params.itemId), text(params.delta), true);
        break;
      case 'item/started':
      case 'item/completed':
        this.item(object(params.item), method === 'item/completed');
        break;
      case 'item/commandExecution/outputDelta':
      case 'item/fileChange/outputDelta':
      case 'item/mcpToolCall/progress':
        this.progress(text(params.itemId), text(params.delta ?? params.message));
        break;
    }
  }

  /** Report a terminal request or transport failure. */
  fail(message: string): void {
    if (!this.settled) this.finish('error', message);
  }

  private complete(turn: JsonObject): void {
    const error = text(object(turn.error).message);

    if (turn.status === 'interrupted') return this.finish('aborted', error || 'aborted');
    if (turn.status !== 'completed') return this.fail(error || 'Codex turn failed');

    this.finish('stop');
  }

  private assistant(id: string, value: string, delta: boolean): void {
    if (!value) return;

    const previous = this.messages.get(id) ?? '';
    if (!delta && previous === value) return;

    this.messages.set(id, delta ? previous + value : value);
    const contentIndex = Array.from(this.messages.keys()).indexOf(id);

    this.emit({
      type: 'message_update',
      assistantMessageEvent: delta
        ? { type: 'text_delta', contentIndex, delta: value }
        : { type: 'text_end', contentIndex, content: value },
    });
  }

  private item(item: JsonObject, completed: boolean): void {
    const id = text(item.id);
    if (!id) return;

    if (item.type === 'agentMessage') {
      if (completed) this.assistant(id, text(item.text), false);
      return;
    }

    const tool = this.tools.get(id) ?? toolFor(item);
    if (!tool) return;

    if (!this.tools.has(id)) {
      this.tools.set(id, tool);
      this.message('toolUse', { type: 'toolCall', id, name: tool.name, arguments: tool.args });
      this.emit({
        type: 'tool_execution_start',
        toolCallId: id,
        toolName: tool.name,
        args: tool.args,
      });
    }

    if (!completed) return;

    this.endTool(id, tool, toolOutput(item, tool.output), toolFailed(item));
  }

  private progress(id: string, delta: string): void {
    const tool = this.tools.get(id);
    if (!tool || !delta) return;

    tool.output += delta;
    this.emit({
      type: 'tool_execution_update',
      toolCallId: id,
      toolName: tool.name,
      partialResult: result(tool.output),
    });
  }

  private endTool(id: string, tool: Tool, output: string, isError: boolean): void {
    this.tools.delete(id);
    const fields = { toolCallId: id, toolName: tool.name, isError };
    const value = result(output);

    this.emit({ type: 'tool_execution_end', ...fields, result: value });
    this.emit({
      type: 'message_end',
      message: { role: 'toolResult', ...fields, ...value, timestamp: Date.now() },
    });
  }

  private message(stopReason: string, call?: ContentBlock, errorMessage?: string): void {
    const content: Array<ContentBlock> = Array.from(this.messages.values(), (value) => ({
      type: 'text',
      text: value,
    }));
    if (call) content.push(call);

    this.emit({
      type: 'message_end',
      message: {
        role: 'assistant',
        content,
        stopReason,
        timestamp: Date.now(),
        ...(errorMessage ? { errorMessage } : {}),
        ...(this.reported ? { usage: this.reported } : {}),
      },
    });
    this.messages.clear();
    this.reported = undefined;
  }

  private finish(reason: 'stop' | 'error' | 'aborted', diagnostic?: string): void {
    const error = diagnostic && this.redact(diagnostic);
    this.settled = true;

    for (const [id, tool] of this.tools)
      this.endTool(id, tool, error || 'Tool did not finish', true);

    this.message(reason, undefined, error);
    this.emit({ type: 'agent_end' });
    this.emit({ type: 'agent_settled' });
  }
}
