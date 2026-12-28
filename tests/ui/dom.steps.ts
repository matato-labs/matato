import { registerHooks } from 'node:module';
import { setImmediate } from 'node:timers/promises';

import { After, Before } from '@cucumber/cucumber';
import { builtinEnvironments } from 'vitest/runtime';

import { restoreGlobals } from '../support/ui/globals.ts';
import type { createUi } from '../support/ui/scenario.tsx';

export interface DomWorld {
  ui: ReturnType<typeof createUi>;
  cleanup: AsyncDisposableStack;
}

Before<DomWorld>({ tags: '@dom', timeout: 15000 }, async function ({ pickle }) {
  this.cleanup = new AsyncDisposableStack();
  const environment = await builtinEnvironments.jsdom.setup(globalThis, {});
  this.cleanup.defer(() => environment.teardown(globalThis));
  this.cleanup.defer(restoreGlobals);
  // Let React finish queued scheduler work after unmount while window still exists.
  this.cleanup.defer(() => setImmediate());

  // The fake AudioWorklet needs the URL supplied by Vite, not the worklet code.
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier.endsWith('?worker&url')) {
        return { shortCircuit: true, url: 'data:text/javascript,export default "/worklet.js"' };
      }
      return next(specifier, context);
    },
  });
  try {
    const { createUi } = await import('../support/ui/scenario.tsx');
    this.ui = createUi();
    if (pickle.tags.some((tag) => tag.name === '@interaction')) {
      const { setupInteractions } = await import('../support/ui/interactions.ts');
      setupInteractions(this);
    }
    this.cleanup.defer(this.ui.close);
  } finally {
    hooks.deregister();
  }
});

After<DomWorld>('@dom', async function () {
  await this.cleanup.disposeAsync();
});
