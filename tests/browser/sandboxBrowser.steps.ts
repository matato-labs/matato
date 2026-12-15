import type * as subject from '../../src/browser/sandboxBrowser.ts';
import { After, Before, Given, Then, When } from '@cucumber/cucumber';
import esmock from 'esmock';
import { expect } from 'expect';
import { fn, spyOn, type Mock } from 'jest-mock';
import type { createSandboxBrowser, SandboxBrowser } from '../../src/browser/sandboxBrowser.ts';

const sandboxStatus = [
  'Layer 1 Sandbox\tNamespace',
  'PID namespaces\tYes',
  'Network namespaces\tYes',
  'Seccomp-BPF sandbox\tYes',
].join('\n');
const privateError = 'https://user:secret@example.invalid /private/profile raw launch error';

function chromiumFixture(status = sandboxStatus) {
  let url = 'about:blank';
  const page = {
    goto: async (next: string) => {
      url = next;
    },
    getByText: () => ({ waitFor: async () => {} }),
    locator: () => ({ innerText: async () => status }),
  };
  const context = {
    pages: () => [page],
    setDefaultTimeout: () => {},
    setDefaultNavigationTimeout: () => {},
    on: () => {},
    close: fn(async () => {}),
  };
  return { context, url: () => url };
}

type SandboxWorld = {
  restoreUid: () => void;
  launch: Mock<
    (profile: string, options: object) => Promise<ReturnType<typeof chromiumFixture>['context']>
  >;
  access: Mock<() => Promise<void>>;
  start: typeof createSandboxBrowser;
  fixture: ReturnType<typeof chromiumFixture>;
  browser?: SandboxBrowser;
  failure?: Error;
};

Before({ tags: '@chromiumSandboxAdapter' }, async function (this: SandboxWorld) {
  const uid = spyOn(process, 'getuid').mockReturnValue(1000);
  this.restoreUid = () => uid.mockRestore();
  this.launch = fn();
  this.access = fn(async () => {});
  const adapter = await esmock<typeof subject>('../../src/browser/sandboxBrowser.ts', {
    playwright: { chromium: { launchPersistentContext: this.launch } },
    'node:fs/promises': {
      access: this.access,
      readlink: async (path: string) => (path === '/bin' ? 'usr/bin' : 'usr/lib'),
    },
    'node:os': { platform: () => 'linux' },
  });
  this.start = adapter.createSandboxBrowser;
});

Given('Chromium reports all required sandbox protections', function (this: SandboxWorld) {
  this.fixture = chromiumFixture();
  this.launch.mockResolvedValue(this.fixture.context);
});

Given(
  'Chromium omits {string} from its sandbox report',
  function (this: SandboxWorld, protection: string) {
    const line = sandboxStatus.split('\n').find((entry) => entry.startsWith(protection + '\t'));
    if (!line) throw new Error('Invalid sandbox protection');
    this.fixture = chromiumFixture(sandboxStatus.replace(line, ''));
    this.launch.mockResolvedValue(this.fixture.context);
  },
);

Given('a required sandbox host file is inaccessible', function (this: SandboxWorld) {
  this.access.mockRejectedValueOnce(new Error(privateError));
});

Given('Chromium launch fails with private details', function (this: SandboxWorld) {
  this.launch.mockRejectedValue(new Error(privateError));
});

When('the sandbox browser starts', async function (this: SandboxWorld) {
  try {
    this.browser = await this.start();
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    this.failure = error;
  }
});

Then('the verified Chromium context opens on a blank page', function (this: SandboxWorld) {
  expect(this.browser?.context).toBe(this.fixture.context);
  expect(this.fixture.url()).toBe('about:blank');
});

Then('Chromium uses its sandbox and disables software rendering', function (this: SandboxWorld) {
  expect(this.launch.mock.calls[0]?.[1]).toMatchObject({
    chromiumSandbox: true,
    ignoreDefaultArgs: expect.arrayContaining(['--enable-unsafe-swiftshader']),
    args: expect.arrayContaining(['--disable-gpu', '--disable-software-rasterizer']),
  });
});

Then('sandbox verification fails', function (this: SandboxWorld) {
  expect(this.failure?.message).toMatch(/sandbox verification failed/);
});

Then('the rejected Chromium context closes once', function (this: SandboxWorld) {
  expect(this.fixture.context.close).toHaveBeenCalledTimes(1);
});

Then('the sandbox reports the Linux host requirements', function (this: SandboxWorld) {
  expect(this.failure?.message).toMatch(/Use non-root Linux with user namespaces/);
});

Then('Chromium never launches', function (this: SandboxWorld) {
  expect(this.launch).not.toHaveBeenCalled();
});

Then('the sandbox reports only a generic launch error', function (this: SandboxWorld) {
  expect(this.failure?.message).toMatch(
    /^Browser unavailable\. Check that the host permits Bubblewrap and nested Chromium sandbox startup\.$/,
  );
});

Then('Chromium launch was attempted only once', function (this: SandboxWorld) {
  expect(this.launch).toHaveBeenCalledTimes(1);
});

After({ tags: '@chromiumSandboxAdapter' }, async function (this: SandboxWorld) {
  try {
    await this.browser?.close();
  } finally {
    this.restoreUid?.();
  }
});
