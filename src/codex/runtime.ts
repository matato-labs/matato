import { capMessage } from '../domain/sessions/index.ts';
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
import { CodexRejection, type CodexClient, type JsonObject } from './client.ts';
import { NativeVoice } from './nativeVoice.ts';
import { CodexEvents } from './events.ts';
import { identifier, openThread } from './thread.ts';

function success(data: RpcData = {}): RpcResponse {
  return { type: 'response', success: true, data };
}

function rejected(error: string): RpcResponse {
  return { type: 'response', success: false, error };
}

type Prompt = Extract<RpcCommand, { type: 'prompt' | 'steer' | 'follow_up' }>;

type Turn = {
  model: string;
  id?: string;
  response: Promise<JsonObject>;
  pending: Array<{ method: string; params: JsonObject }>;
  events: CodexEvents;
};

function notificationTurn(method: string, params: JsonObject) {
  if (method === 'turn/completed' || method === 'turn/started') return identifier(params.turn);
  return typeof params.turnId === 'string' ? params.turnId : undefined;
}

/** Adapt the session command protocol to one Codex app-server thread. */
export class CodexRuntime {
  readonly nativeVoice: NativeVoice;
  private threadId = '';
  private turn?: Turn;
  private model!: Model;
  private level: ThinkingLevel;

  constructor(
    private readonly client: CodexClient,
    private readonly options: HarnessOptions,
    private readonly start: RuntimeStart,
    private readonly transcript: ReturnType<typeof transcriptWriter>,
  ) {
    this.nativeVoice = new NativeVoice(client, () => this.threadId);
    this.level = start.thinkingLevel;
  }

  private transcriptEvent(method: string, params: JsonObject) {
    const { role, text } = params;
    if (method !== 'thread/realtime/transcript/done') return;
    if (role !== 'user' && role !== 'assistant') return;
    if (typeof text !== 'string' || !text.trim()) return;

    this.emit({
      type: 'message_end',
      message: { role, content: [{ type: 'text', text: text.trim() }], timestamp: Date.now() },
    });
  }

  notify(method: string, params: JsonObject) {
    if (params.threadId !== this.threadId) return;
    if (this.nativeVoice.active && method.startsWith('thread/realtime/')) {
      this.nativeVoice.notify(method, params);
      this.transcriptEvent(method, params);
      return;
    }
    this.adoptDelegation(method, params);
    const turn = this.turn;
    if (!turn) return;

    // Notifications can share a read with the response or trail a previous turn.
    if (!turn.id) {
      turn.pending.push({ method, params });
      return;
    }

    const id = notificationTurn(method, params);
    if (!id || id === turn.id) turn.events.notify(method, params);
  }

  private adoptDelegation(method: string, params: JsonObject) {
    // A native delegation starts inside Codex, without a Matato prompt.
    if (!this.nativeVoice.active || method !== 'turn/started' || this.turn) return;

    const id = identifier(params.turn);
    if (!id) return;

    this.turn = {
      id,
      model: this.model.id,
      events: new CodexEvents(this.emit, this.client.redact),
      pending: [],
      response: Promise.resolve({}),
    };
    this.emit({ type: 'agent_start' });
  }

  private emit = (event: PiEvent) => {
    if (event.type === 'agent_settled') this.turn = undefined;
    if (event.type === 'message_end') {
      const message =
        event.message.role === 'assistant'
          ? { ...event.message, provider: 'codex', model: this.turn?.model }
          : event.message;
      this.transcript.append({ type: 'message', message });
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
      const thread = await openThread(this.client, this.options, this.start, this.transcript);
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
      isStreaming: Boolean(this.turn),
    });
  }

  private async prompt(command: Prompt) {
    if (this.turn) return rejected('A Codex turn is already running');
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
    const model = this.model.id;
    const turn: Turn = {
      model,
      events: new CodexEvents(this.emit, this.client.redact),
      pending: [],
      response: Promise.resolve().then(() => {
        this.emit({ type: 'agent_start' });
        this.emit({ type: 'message_end', message });

        return this.client.request('turn/start', {
          threadId: this.threadId,
          input,
          model,
          effort: this.level === 'off' ? 'none' : this.level,
        });
      }),
    };
    this.turn = turn;

    try {
      turn.id = identifier((await turn.response).turn);
      if (!turn.id) throw new Error('Missing Codex turn ID');
      for (const { method, params } of turn.pending) this.notify(method, params);
      turn.pending.length = 0;
      return success({ disposition: 'started' });
    } catch (error) {
      if (error instanceof CodexRejection) {
        turn.events.fail(error.message);
        return rejected(error.message);
      }

      // Only a refusal is safe to settle. Let the dispatcher retain uncertainty.
      this.client.fail(error instanceof Error ? error : new Error('Codex turn failed'));
      throw error;
    }
  }

  private async abort() {
    const turn = this.turn;
    if (!turn) return success();

    if (!turn.id) await turn.response;
    if (this.turn === turn && turn.id)
      await this.client.request('turn/interrupt', { threadId: this.threadId, turnId: turn.id });

    return success();
  }

  private async query(command: RpcCommand): Promise<RpcResponse> {
    switch (command.type) {
      case 'get_state':
        return this.state();
      case 'get_commands':
        return success({ commands: [] });
      case 'get_messages':
        return success({
          messages: this.transcript.flatMapMessages((message) => [capMessage(message)]),
        });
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
        return this.abort();
      case 'prompt':
      case 'steer':
      case 'follow_up':
        return this.prompt(command);
      default:
        return this.configure(command);
    }
  };
}
