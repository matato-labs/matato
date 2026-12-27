import type { HarnessPort, Model, RuntimeStart } from '../domain/sessions/index.ts';
import type { HarnessOptions } from '../harness/options.ts';
import { transcriptWriter } from '../storage/transcriptWriter.ts';
import { CodexClient } from './client.ts';
import { CodexRuntime } from './runtime.ts';

function startWorker(options: HarnessOptions, start: RuntimeStart) {
  const url = options.baseUrl?.();
  if (options.bridge && !url) throw new Error('Codex bridge URL is not ready');
  const transcript = transcriptWriter(start.session.session_file, start.session.pi_session_id);
  const sessionId = start.session.id;
  let generation = start.generation;
  const release = () => {
    options.bridge?.revoke(sessionId, generation);
    transcript.close();
  };

  try {
    const token = options.bridge?.issue(sessionId, start.session.agent_id, generation);
    const client = new CodexClient(
      { ...options, voice: start.session.source === 'voice' },
      (method, params) => runtime.notify(method, params),
      (error) => {
        release();
        start.onExit(error.message);
      },
      token ? { MATATO_BRIDGE_TOKEN: token } : {},
    );
    const runtime = new CodexRuntime(client, options, start, transcript);
    return {
      nativeVoice: runtime.nativeVoice,
      request: runtime.request,
      async respond() {
        throw new Error('Codex does not accept extension dialogs');
      },
      setGeneration(next: string) {
        options.bridge?.updateGeneration(sessionId, next);
        generation = next;
      },
      async stop() {
        try {
          await client.stop();
        } finally {
          release();
        }
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}

/** Share one temporary catalog worker across simultaneous requests. */
export function createCodex(options: HarnessOptions): HarnessPort {
  let discovery: CodexClient | undefined;
  let pending: Promise<Array<Model>> | undefined;
  let closed = false;

  return {
    start(start) {
      if (closed) throw new Error('Codex is closed');
      return startWorker(options, start);
    },
    async discoverModels() {
      if (closed) throw new Error('Codex is closed');
      if (pending) return pending;
      const client = new CodexClient(
        options,
        () => {},
        () => {},
      );
      discovery = client;
      pending = client.models().finally(async () => {
        await client.stop();
        discovery = undefined;
        pending = undefined;
      });
      return pending;
    },
    async close() {
      closed = true;
      await discovery?.stop();
    },
  };
}
