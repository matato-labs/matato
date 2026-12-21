import type { Harness } from '../domain/settings/index.ts';
import type { HarnessPort } from '../domain/sessions/index.ts';
import { createPi } from '../pi/index.ts';
import { createCodex } from '../codex/index.ts';
import type { HarnessOptions } from './options.ts';

/** Resolve the workspace choice at worker creation. Never reroute a live command. */
export function createHarness(selected: () => Harness, options: HarnessOptions): HarnessPort {
  const adapters = { pi: createPi(options), codex: createCodex(options) };

  return {
    start: (start) => adapters[selected()].start(start),
    discoverModels: (preview = selected()) => adapters[preview].discoverModels(),
    async close() {
      const results = await Promise.allSettled(
        Object.values(adapters).map((adapter) => adapter.close()),
      );
      const failed = results.find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
    },
  };
}
