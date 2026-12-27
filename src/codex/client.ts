import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

import type { JsonObject, JsonValue, Model } from '../domain/sessions/index.ts';
import { thinkingLevels } from '../domain/settings/index.ts';
import type { HarnessOptions } from '../harness/options.ts';
import {
  redactDiagnostics,
  safeChildEnvironment,
  type ChildEnvironment,
} from '../pi/environment.ts';
import { JsonlFramer } from '../pi/framer.ts';
import { ProcessOwnership } from '../pi/processOwnership.ts';
import { stopServer } from './stopServer.ts';

export type { JsonObject, JsonValue } from '../domain/sessions/index.ts';

/** An explicit refusal, distinct from an unacknowledged request. */
export class CodexRejection extends Error {}

type Pending = {
  resolve(result: JsonObject): void;
  reject(error: Error): void;
  timer: NodeJS.Timeout;
};

function object(value: JsonValue | undefined): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function addReasoning(entry: JsonObject, result: Model) {
  if (Array.isArray(entry.supportedReasoningEfforts)) {
    result.reasoning = entry.supportedReasoningEfforts.length > 0;
    const supported = entry.supportedReasoningEfforts.flatMap((effort) =>
      object(effort) ? [effort.reasoningEffort] : [],
    );
    const levels = thinkingLevels.filter((level) =>
      supported.includes(level === 'off' ? 'none' : level),
    );
    if (levels.length) result.thinking_levels = levels;
  }
}

function model(entry: JsonValue): Array<Model> {
  if (!object(entry) || entry.hidden) return [];
  const id = entry.model ?? entry.id;
  if (typeof id !== 'string' || !id) return [];

  const result: Model = { provider: 'codex', id };
  if (entry.isDefault === true) result.isDefault = true;
  if (typeof entry.displayName === 'string') result.name = entry.displayName;
  if (Array.isArray(entry.inputModalities))
    result.input = entry.inputModalities.filter((item) => typeof item === 'string');
  addReasoning(entry, result);
  return [result];
}

/** A single initialized Codex app-server connection over JSONL stdio. */
export class CodexClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly ownership = new ProcessOwnership();
  private readonly environment: ChildEnvironment;
  private readonly framer = new JsonlFramer();
  private readonly pending = new Map<number, Pending>();
  private readonly ready: Promise<void>;
  private readonly exited: Promise<void>;
  private sequence = 0;
  private failure?: Error;
  private stopping?: Promise<void>;

  /** Start the server and queue requests behind the initialization handshake. */
  constructor(
    private readonly options: HarnessOptions & { voice?: boolean },
    private readonly onNotification: (method: string, params: JsonObject) => void,
    private readonly onExit: (error: Error) => void,
    extraEnv: Record<string, string> = {},
  ) {
    this.environment = {
      ...safeChildEnvironment(options.environment ?? process.env, extraEnv),
      ...this.ownership.environment,
    };
    const args = [
      ...(options.executableArgs ?? []),
      'app-server',
      '--listen',
      'stdio://',
      '-c',
      'approval_policy="never"',
      '-c',
      'sandbox_mode="danger-full-access"',
    ];
    this.child = spawn(options.executable ?? 'codex', args, {
      cwd: options.workingDirectory,
      env: this.environment,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: 'pipe',
    });
    this.exited = new Promise((resolve) => {
      this.child.once('exit', (code, signal) => {
        resolve();
        this.fail(new Error(`Codex exited with ${signal ?? `status ${code}`}`));
      });
      this.child.once('error', (error) => {
        if (!this.child.pid) resolve();
        this.fail(new Error(`Could not run Codex: ${error.message}`));
      });
    });
    this.child.stderr.resume();
    for (const stream of [this.child.stdin, this.child.stdout, this.child.stderr])
      stream.on('error', (error: Error) => this.fail(error));
    this.child.stdout.on('data', (chunk: Buffer) => this.receive(chunk));
    this.child.stdout.on('end', () => {
      this.receive();
      this.fail(new Error('Codex closed its output'));
    });

    this.ready = this.call('initialize', {
      ...(options.voice ? { capabilities: { experimentalApi: true } } : {}),
      clientInfo: { name: 'matato', version: '1.0.0' },
    })
      .then(() => this.write({ method: 'initialized', params: {} }))
      .catch((error: Error) => this.fail(error));
  }

  /** Send a request once. A timeout does not imply that delivery failed. */
  async request(method: string, params: JsonObject): Promise<JsonObject> {
    await this.ready;
    return this.call(method, params);
  }

  /** Read every visible page of the provider's model catalog. */
  async models(): Promise<Array<Model>> {
    const models: Array<Model> = [];
    const seen = new Set<string>();
    let params: JsonObject = {};
    for (;;) {
      const { data, nextCursor } = await this.request('model/list', params);
      if (!Array.isArray(data)) throw new Error('Invalid Codex model list');
      models.push(...data.flatMap(model));
      if (nextCursor == null) return models;
      if (typeof nextCursor !== 'string' || seen.has(nextCursor))
        throw new Error('Invalid Codex model cursor');
      seen.add(nextCursor);
      params = { cursor: nextCursor };
    }
  }

  private async call(method: string, params: JsonObject): Promise<JsonObject> {
    if (this.failure) throw this.failure;
    if (this.pending.size >= 64) throw new CodexRejection('Too many pending Codex requests');
    const id = ++this.sequence;
    this.write({ id, method, params });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Codex ${method} timed out; delivery is uncertain`));
      }, this.options.commandTimeoutMs ?? 15_000);
      this.pending.set(id, { resolve, reject, timer });
    });
  }

  private write(record: JsonObject): void {
    if (this.failure) throw this.failure;
    const line = JSON.stringify(record) + '\n';
    if (Buffer.byteLength(line) > 16_777_216) throw new CodexRejection('Codex request too large');
    this.child.stdin.write(line);
  }

  private receive(chunk?: Buffer): void {
    if (this.failure) return;
    try {
      const lines = chunk ? this.framer.push(chunk) : this.framer.finish();
      for (const line of lines) {
        if (line.trim()) this.dispatch(JSON.parse(line));
      }
    } catch {
      this.fail(new Error('Invalid Codex protocol record'));
    }
  }

  private dispatch(record: JsonValue): void {
    if (!object(record)) throw new Error('Invalid record');
    const { method, params, id } = record;
    if (typeof method === 'string') {
      if (id === undefined) this.onNotification(method, object(params) ? params : {});
      // Never grant permissions or wait for interactive input on server requests.
      else this.write({ id, error: { code: -32601, message: 'Interactive requests unsupported' } });
      return;
    }

    this.respond(record);
  }

  private respond({ id, result, error }: JsonObject): void {
    if (typeof id !== 'number') throw new Error('Missing response ID');
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    if (object(error) && typeof error.message === 'string')
      pending.reject(new CodexRejection(this.redact(error.message)));
    else if (object(result)) pending.resolve(result);
    else pending.reject(new Error('Invalid Codex response'));
  }

  /** Scrub worker diagnostics before publishing or persisting them. */
  redact = (message: string): string => redactDiagnostics(message, this.environment);

  /** Fence a failed worker and report its exit after cleanup. */
  fail(error: Error): void {
    if (this.failure) return;
    this.failure = error;
    void this.stop().then(
      () => this.onExit(error),
      (failure: Error) => this.onExit(failure),
    );
  }

  /** Reject outstanding calls and wait for server and descendant cleanup. */
  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    this.failure ??= new Error('Codex stopped');
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(this.failure);
    }
    this.pending.clear();
    this.stopping = stopServer(
      this.child,
      this.exited,
      this.ownership,
      this.options.shutdownGraceMs,
    );
    return this.stopping;
  }
}
