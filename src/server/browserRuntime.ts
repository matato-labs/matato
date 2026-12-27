import { randomBytes } from 'node:crypto';

import { createManagedBrowser } from '../browser/managedBrowser.ts';
import { BrowserService } from '../domain/browser/index.ts';
import type {
  HarnessPort,
  HarnessRuntime,
  RuntimeStart,
  Session,
} from '../domain/sessions/index.ts';

export type BrowserRuntimeOptions = {
  workspaceId: string;
  available?(session: Session): boolean;
};

export function createBrowserRuntime(options: BrowserRuntimeOptions): BrowserService {
  return new BrowserService({
    workspaceId: options.workspaceId,
    available: options.available,
    now: Date.now,
    secret: () => randomBytes(32).toString('base64url'),
    launch: (_scope, changed) => createManagedBrowser(changed),
  });
}

/** Revoke synchronously, then reap the browser before the existing Pi stop handle. */
export function withBrowserRuntime(
  harness: HarnessPort,
  browser: BrowserService,
  onError: (error: Error) => void,
): HarnessPort {
  const reportCleanupFailure = () => onError(new Error('Browser cleanup unconfirmed'));

  function start(options: RuntimeStart): HarnessRuntime {
    const runtimeGeneration = options.generation;
    browser.track(options.session, runtimeGeneration);
    const revoke = () => browser.revoke(options.session.id, runtimeGeneration);
    let runtime: HarnessRuntime;
    try {
      runtime = harness.start({
        ...options,
        onExit: (message) => {
          void revoke().catch(reportCleanupFailure);
          options.onExit(message);
        },
        onFailure: (message) => {
          void revoke().catch(reportCleanupFailure);
          options.onFailure?.(message);
        },
      });
    } catch (error) {
      void revoke().catch(reportCleanupFailure);
      throw error;
    }
    return {
      nativeVoice: runtime.nativeVoice,
      request: (command) => runtime.request(command),
      respond: (response) => runtime.respond(response),
      setGeneration: (next) => {
        // Pi rotates this credential generation on every agent_start, not every process start.
        runtime.setGeneration(next);
        browser.authorizeBotGeneration(options.session.id, runtimeGeneration, next);
      },
      stop: async () => {
        try {
          await revoke();
        } finally {
          await runtime.stop();
        }
      },
    };
  }

  return {
    start,
    discoverModels: (preview) => harness.discoverModels(preview),
    close: async () => {
      try {
        await browser.close();
      } finally {
        await harness.close();
      }
    },
  };
}
