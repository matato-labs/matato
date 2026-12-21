import type {
  Message,
  Model,
  PiEvent,
  RpcCommand,
  RpcData,
  RpcResponse,
  RuntimeStart,
  ThinkingLevel,
} from '../domain/sessions/index.ts';
import type { HarnessOptions } from '../harness/options.ts';
import { hostContextPrompt } from '../prompt.ts';
import type { transcriptWriter } from '../storage/transcriptWriter.ts';
import type { CodexClient, JsonObject } from './client.ts';
import { CodexEvents } from './events.ts';
import { identifier, openThread } from './thread.ts';

function success(data: RpcData = {}): RpcResponse {
  return { type: 'response', success: true, data };
}

function rejected(error: string): RpcResponse {
  return { type: 'response', success: false, error };
}

type Prompt = Extract<RpcCommand, { type: 'prompt' | 'steer' | 'follow_up' }>;

function notificationTurn(method: string, params: JsonObject) {
  if (method === 'turn/completed' || method === 'turn/started') return identifier(params.turn);
  return typeof params.turnId === 'string' ? params.turnId : undefined;
}

/** Adapt the session command protocol to one Codex app-server thread. */
export class CodexRuntime {
  private threadId = '';
  private turnId?: string;
  private events?: CodexEvents;
  private model!: Model;
  private level: ThinkingLevel;
  private readonly messages: Array<Message>;

  constructor(
    private readonly client: CodexClient,
    private readonly options: HarnessOptions,
    private readonly start: RuntimeStart,
    private readonly transcript: ReturnType<typeof transcriptWriter>,
  ) {
    this.level = start.thinkingLevel;
    this.messages = [...(start.history ?? [])];
  }

  notify(method: string, params: JsonObject) {
    if (!this.events || params.threadId !== this.threadId) return;
    const id = notificationTurn(method, params);
    if (this.turnId && id && id !== this.turnId) return;
    if (method === 'turn/started') this.turnId = id;
    this.events.notify(method, params);
  }

  private emit = (event: PiEvent) => {
    if (event.type === 'agent_settled') {
      this.turnId = undefined;
      this.events = undefined;
    }
    if (event.type === 'message_end') {
      const message =
        event.message.role === 'assistant'
          ? { ...event.message, provider: 'codex', model: this.model.id }
          : event.message;
      this.transcript.append({ type: 'message', message });
      this.messages.push(message);
      this.start.onEvent({ ...event, message });
      return;
    }
    this.start.onEvent(event);
  };

  private select(model: Model) {
    this.model = model;
    this.transcript.append({ type: 'model_change', provider: 'codex', modelId: model.id });
    const levels = this.levels();
    this.thinking(levels.includes(this.level) ? this.level : (levels[0] ?? 'off'));
  }

  private levels(): Array<ThinkingLevel> {
    return this.model.thinking_levels?.length
      ? this.model.thinking_levels
      : ['low', 'medium', 'high'];
  }

  private thinking(level: ThinkingLevel) {
    this.level = level;
    this.transcript.append({ type: 'thinking_level_change', thinkingLevel: level });
  }

  private async state() {
    if (!this.threadId) {
      const thread = await openThread(
        this.client,
        this.options,
        this.start,
        this.options.baseUrl?.(),
      );
      this.threadId = thread.threadId;
      const models = await this.client.models();
      this.select(
        models.find((entry) => entry.id === thread.model) ?? {
          provider: 'codex',
          id: thread.model,
        },
      );
    }
    return success({
      model: this.model,
      thinkingLevel: this.level,
      isStreaming: Boolean(this.events),
    });
  }

  private async prompt(command: Prompt) {
    if (this.events) return rejected('A Codex turn is already running');
    const text = command.hostContext
      ? hostContextPrompt(command.hostContext, command.message)
      : command.message;
    const images = command.images ?? [];
    const input = [
      { type: 'text', text, text_elements: [] },
      ...images.map(({ data, mimeType }) => ({
        type: 'image',
        url: `data:${mimeType};base64,${data}`,
      })),
    ];
    const message: Message = {
      role: 'user',
      timestamp: Date.now(),
      content: [
        { type: 'text', text },
        ...images.map((image) => ({ ...image, type: 'image' as const })),
      ],
    };
    const events = new CodexEvents(this.emit);
    this.events = events;
    this.emit({ type: 'agent_start' });
    this.emit({ type: 'message_end', message });
    try {
      const result = await this.client.request('turn/start', {
        threadId: this.threadId,
        input,
        model: this.model.id,
        effort: this.level === 'off' ? 'none' : this.level,
      });
      if (this.events === events) this.turnId = identifier(result.turn);
      return success({ disposition: 'started' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Codex turn failed';
      events.fail(message);
      return rejected(message);
    }
  }

  private async query(command: RpcCommand): Promise<RpcResponse> {
    switch (command.type) {
      case 'get_state':
        return this.state();
      case 'get_commands':
        return success({ commands: [] });
      case 'get_messages':
        return success({ messages: this.messages });
      case 'get_available_models':
        return success({ models: await this.client.models() });
      case 'get_available_thinking_levels':
        return success({ levels: this.levels() });
      default:
        return rejected(`Codex does not support ${command.type}`);
    }
  }

  private async configure(command: RpcCommand): Promise<RpcResponse> {
    switch (command.type) {
      case 'set_model': {
        const model = (await this.client.models()).find(
          (entry) => entry.id === command.modelId && entry.provider === command.provider,
        );
        if (!model) return rejected('Model not available in Codex');
        this.select(model);
        this.emit({ type: 'thinking_level_changed', level: this.level });
        return success(model);
      }
      case 'set_thinking_level':
        if (!this.levels().includes(command.level))
          return rejected('Unsupported Codex thinking level');
        this.thinking(command.level);
        return success({ level: this.level });
      default:
        return this.query(command);
    }
  }

  request = async (command: RpcCommand): Promise<RpcResponse> => {
    switch (command.type) {
      case 'set_session_name':
        this.emit({ type: 'session_info_changed', name: command.name });
        return success();
      case 'abort':
        if (this.turnId)
          await this.client.request('turn/interrupt', {
            threadId: this.threadId,
            turnId: this.turnId,
          });
        return success();
      case 'prompt':
      case 'steer':
      case 'follow_up':
        return this.prompt(command);
      default:
        return this.configure(command);
    }
  };
}
