import { test as base, expect } from 'vitest';

import { createTestBed, type TestBed } from './testBed.ts';

export { expect };

export const test = base.extend<{ bed: TestBed }>({
  bed: async ({ task: _task }, use) => {
    const bed = await createTestBed();
    try {
      await use(bed);
    } finally {
      await bed.close();
    }
  },
});

export { createConversation } from './conversation.ts';
