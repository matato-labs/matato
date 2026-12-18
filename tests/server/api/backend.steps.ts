import { After, Before } from '@cucumber/cucumber';

import { createTestBed, type TestBed } from '../../support/testBed.ts';

export interface BackendWorld {
  bed: TestBed;
}

let built = false;

Before<BackendWorld>({ tags: '@backend', timeout: 60000 }, async function () {
  if (!built) {
    const { default: buildUi } = await import('../../support/buildUi.ts');
    // Vite sets NODE_ENV to production, which would disable React's test helpers.
    const mode = process.env.NODE_ENV;
    try {
      await buildUi();
      built = true;
    } finally {
      if (mode === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = mode;
    }
  }
  this.bed = await createTestBed();
});

After<BackendWorld>({ tags: '@backend', timeout: 15000 }, async function () {
  await this.bed?.close();
});
