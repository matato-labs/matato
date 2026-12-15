import type * as subject from '../../src/browser/managedBrowser.ts';
import { After, Given, Then, When } from '@cucumber/cucumber';
import esmock from 'esmock';
import { expect } from 'expect';
import type { BrowserContext } from 'playwright';
import type { createManagedBrowser } from '../../src/browser/managedBrowser.ts';
import type { createSandboxBrowser } from '../../src/browser/sandboxBrowser.ts';
import { BrowserLaunchFailure, BrowserService } from '../../src/domain/browser/index.ts';
import type { Session } from '../../src/domain/sessions/index.ts';

const session: Session = {
  id: 'one',
  name: 'Fixture',
  agent_id: 1,
  source: 'web',
  status: 'idle',
  session_file: null,
  pi_session_id: null,
  pinned_at: null,
  archived_at: null,
  last_activity_at: null,
  created_at: '',
  updated_at: '',
};

type ManagedWorld = {
  start: typeof createManagedBrowser;
  closed: boolean;
  confirmed: boolean;
  service: BrowserService;
  failures: Array<Error>;
  failure: Error;
};

async function managedAdapter(launch: typeof createSandboxBrowser) {
  const adapter = await esmock<typeof subject>('../../src/browser/managedBrowser.ts', {
    '../../src/browser/sandboxBrowser.ts': { createSandboxBrowser: launch },
  });
  return adapter.createManagedBrowser;
}

async function failureOf<T>(operation: Promise<T>): Promise<Error> {
  try {
    await operation;
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error('Expected browser operation to fail');
}

Given('a sandbox with no browser connection', async function (this: ManagedWorld) {
  this.closed = false;
  const context: Pick<BrowserContext, 'pages' | 'on' | 'browser'> = {
    pages: () => [],
    on: () => context as BrowserContext,
    browser: () => null,
  };

  this.start = await managedAdapter(async () => ({
    context: context as BrowserContext,
    close: async () => {
      this.closed = true;
    },
  }));
});

When('the managed browser starts', async function (this: ManagedWorld) {
  this.failure = await failureOf(this.start(() => {}));
});

Then('startup reports incompatible browser controls', function (this: ManagedWorld) {
  expect(this.failure.message).toMatch(
    /^Browser unavailable\. Could not initialize browser controls\. Check system Chromium compatibility with Playwright\.$/,
  );
});

Then('the managed browser closes the sandbox', function (this: ManagedWorld) {
  expect(this.closed).toBe(true);
});

Given(
  'three tracked browser sessions whose launches fail without confirmed cleanup',
  async function (this: ManagedWorld) {
    this.confirmed = false;
    this.start = await managedAdapter(async () => {
      throw new BrowserLaunchFailure(async () => {
        if (!this.confirmed) throw new Error('Fixture ownership fencing failed');
      });
    });
    this.service = new BrowserService({
      workspaceId: 'fixture',
      now: Date.now,
      secret: () => crypto.randomUUID(),
      launch: () => this.start(() => {}),
    });
    for (const id of ['one', 'two', 'three']) this.service.track({ ...session, id }, id);
  },
);

When('each session requests its browser tabs', async function (this: ManagedWorld) {
  this.failures = [];
  for (const id of ['one', 'two', 'three']) {
    this.failures.push(await failureOf(this.service.bot(id, id, { type: 'list' })));
  }
});

Then('the first two sessions report unavailable browsers', function (this: ManagedWorld) {
  expect(this.failures[0].message).toMatch(/unavailable/);
  expect(this.failures[1].message).toMatch(/unavailable/);
});

Then('the third session reports exhausted browser capacity', function (this: ManagedWorld) {
  expect(this.failures[2].message).toMatch(/capacity/);
});

When(
  'the browser service shuts down without confirmed cleanup',
  async function (this: ManagedWorld) {
    this.failure = await failureOf(this.service.close());
  },
);

Then('shutdown reports a cleanup failure', function (this: ManagedWorld) {
  expect(this.failure.message).toMatch(/cleanup/);
});

Then('both failed browser sessions are {string}', function (this: ManagedWorld, status: string) {
  expect(this.service.metadata('one').status).toBe(status);
  expect(this.service.metadata('two').status).toBe(status);
});

When(
  'cleanup is confirmed and the browser service shuts down again',
  async function (this: ManagedWorld) {
    this.confirmed = true;
    await this.service.close();
  },
);

After({ tags: '@managedBrowserAdapter' }, async function (this: ManagedWorld) {
  this.confirmed = true;
  await this.service?.close();
});
