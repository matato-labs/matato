import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { BrowserService, type BrowserDriver } from '../../src/domain/browser/index.ts';
import type {
  HarnessPort,
  HarnessRuntime,
  RuntimeStart,
  Session,
} from '../../src/domain/sessions/index.ts';
import { withBrowserRuntime } from '../../src/server/browserRuntime.ts';

const session: Session = {
  id: 'fixture',
  name: 'Fixture',
  agent_id: 1,
  source: 'web',
  status: 'stopped',
  session_file: null,
  pi_session_id: null,
  pinned_at: null,
  archived_at: null,
  last_activity_at: null,
  created_at: '',
  updated_at: '',
};

function signal() {
  let release = () => {};
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

function fixture(launchReady: Promise<void> = Promise.resolve(), available = true) {
  const closeStarted = signal();
  const reported = signal();
  const events: Array<string> = [];
  const callbacks: Array<RuntimeStart> = [];
  const errors: Array<string> = [];
  let finishClose = () => {};
  let failClose = () => {};
  const closing = new Promise<void>((resolve, reject) => {
    finishClose = resolve;
    failClose = () => reject(new Error('Fixture cleanup failed'));
  });
  const driver: BrowserDriver = {
    list: async () => ({ tools: [] }),
    call: async (name) => {
      events.push(name);
      return {};
    },
    openLink: async () => 'target',
    closeTab: async () => {},
    tabs: async () => [{ targetId: 'target', title: 'Fixture', url: 'about:blank' }],
    capture: async () => {},
    input: async () => {},
    releaseInputs: async () => {},
    close: async () => {
      events.push('browser.close');
      closeStarted.release();
      await closing;
    },
  };
  const browser = new BrowserService({
    workspaceId: 'fixture',
    available: () => available,
    now: Date.now,
    secret: () => crypto.randomUUID(),
    launch: async () => {
      await launchReady;
      return driver;
    },
  });
  const runtime: HarnessRuntime = {
    request: async () => ({ type: 'response', success: true }),
    respond: async () => {},
    stop: async () => {
      events.push('pi.stop');
    },
    setGeneration: () => {
      events.push('pi.generation');
    },
  };
  const pi: HarnessPort = {
    start: (options) => {
      callbacks.push(options);
      return runtime;
    },
    discoverModels: async () => [],
    close: async () => {
      events.push('pi.close');
    },
  };
  const options = (generation: string): RuntimeStart => ({
    session,
    generation,
    profile: null,
    model: null,
    thinkingLevel: 'off',
    onEvent: () => {},
    onExit: () => {
      events.push('exit');
    },
    onFailure: () => {
      events.push('failure');
    },
  });
  return {
    browser,
    pi: withBrowserRuntime(pi, browser, (error) => {
      errors.push(error.message);
      reported.release();
    }),
    closeStarted: closeStarted.ready,
    reported: reported.ready,
    options,
    callbacks,
    events,
    errors,
    finishClose,
    failClose,
  };
}

type Worker = {
  bed: ReturnType<typeof fixture>;
  runtime: HarnessRuntime;
  token: string;
  before: ReturnType<BrowserService['metadata']>;
  stopped: Promise<void>;
  statusAtStop: ReturnType<BrowserService['metadata']>['status'];
  admissionDenied: boolean;
  launch: ReturnType<typeof signal>;
  rejected: Promise<void>;
};

function start(worker: Worker, generation: string, ready?: Promise<void>, available = true) {
  worker.bed = fixture(ready, available);
  worker.runtime = worker.bed.pi.start(worker.bed.options(generation));
}

function connect(worker: Worker) {
  return worker.bed.browser.connect(
    'fixture',
    worker.token,
    () => true,
    () => {},
  );
}

Given('a Pi worker with a running browser and a viewer admission', async function (this: Worker) {
  start(this, 'g1');
  const { browser } = this.bed;
  await browser.bot('fixture', 'g1', { type: 'list' });
  this.token = browser.admission('fixture').token;
  this.before = browser.metadata('fixture');
});

When('the worker starts stopping', function (this: Worker) {
  this.stopped = this.runtime.stop();
  // Check before yielding control to the asynchronous close.
  this.statusAtStop = this.bed.browser.metadata('fixture').status;
  this.admissionDenied = false;
  try {
    connect(this);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    this.admissionDenied = true;
  }
});

Then('the browser immediately ends and rejects the viewer admission', function (this: Worker) {
  expect(this.statusAtStop).toBe('ended');
  expect(this.admissionDenied).toBe(true);
});

Then('Pi waits for browser cleanup before stopping', async function (this: Worker) {
  const { closeStarted, events, finishClose, pi } = this.bed;
  await closeStarted;
  expect(events).toEqual(['browser.close']);
  finishClose();
  await this.stopped;
  expect(events).toEqual(['browser.close', 'pi.stop']);
  await pi.close();
  expect(events.at(-1)).toBe('pi.close');
});

When('the browser fails to close during worker shutdown', function (this: Worker) {
  this.stopped = this.runtime.stop();
  this.bed.failClose();
  return expect(this.stopped).rejects.toThrow(/browser cleanup unconfirmed/i);
});

Then('Pi still stops and reports uncertain cleanup', function (this: Worker) {
  expect(this.bed.events).toEqual(['browser.close', 'pi.stop']);
  expect(this.bed.browser.metadata('fixture').status).toBe('uncertain');
});

Then(
  'application shutdown retries cleanup and reports the failure on worker exit',
  async function (this: Worker) {
    const { pi, events, callbacks, reported, errors } = this.bed;
    await expect(pi.close()).rejects.toThrow(/browser cleanup unconfirmed/i);
    expect(events.slice(2)).toEqual(['browser.close', 'pi.close']);
    callbacks[0]!.onExit('Fixture exited');
    await reported;
    expect(errors).toEqual(['Browser cleanup unconfirmed']);
  },
);

When('the worker changes turn credentials', function (this: Worker) {
  this.runtime.setGeneration('g2');
});

Then(
  'only the new turn can use the same browser and the viewer admission survives',
  async function (this: Worker) {
    const { browser } = this.bed;
    expect(browser.metadata('fixture')).toEqual(this.before);
    await expect(browser.bot('fixture', 'g1', { type: 'list' })).rejects.toThrow(/generation/);
    await browser.bot('fixture', 'g2', { type: 'list' });
    expect(browser.metadata('fixture').generation).toBe('g1');
    expect(() => connect(this)).not.toThrow();
  },
);

When('the worker fails', function (this: Worker) {
  this.bed.callbacks[0]!.onFailure?.('fixture failure');
});

Then('its browser ends', function (this: Worker) {
  expect(this.bed.browser.metadata('fixture').status).toBe('ended');
  expect(this.bed.events).toContain('failure');
});

When('a replacement starts before the failed worker exits', function (this: Worker) {
  const { pi, options, callbacks } = this.bed;
  pi.start(options('g3'));
  callbacks[0]!.onExit('old worker exited');
});

Then("only the replacement's own exit ends its browser", async function (this: Worker) {
  const { browser, callbacks, finishClose, pi } = this.bed;
  expect(browser.metadata('fixture')).toMatchObject({ generation: 'g3', status: 'not-started' });
  callbacks[1]!.onExit('current worker exited');
  expect(browser.metadata('fixture').status).toBe('ended');
  finishClose();
  await pi.close();
});

Given('a click waiting for browser startup', function (this: Worker) {
  this.launch = signal();
  start(this, 'g1', this.launch.ready);
  const { browser } = this.bed;
  const stale = browser.bot('fixture', 'g1', {
    type: 'call',
    name: 'browser_click',
    arguments: { ref: 'e1' },
  });
  this.rejected = expect(stale).rejects.toThrow(/generation/);
  this.before = browser.metadata('fixture');
  expect(this.before.status).toBe('starting');
});

When('browser startup finishes', function (this: Worker) {
  this.launch.release();
});

Then(
  'the old click is rejected and the new turn can inspect the same browser',
  async function (this: Worker) {
    const { events, browser, finishClose, pi } = this.bed;
    await this.rejected;
    expect(events).not.toContain('browser_click');
    await browser.bot('fixture', 'g2', { type: 'call', name: 'browser_snapshot', arguments: {} });
    expect(events).toContain('browser_snapshot');
    expect(browser.metadata('fixture')).toMatchObject({
      generation: this.before.generation,
      browserId: this.before.browserId,
      status: 'watching',
    });
    finishClose();
    await pi.close();
  },
);

Given('a Pi worker whose browser was revoked', async function (this: Worker) {
  start(this, 'runtime');
  const { browser, finishClose } = this.bed;
  await browser.bot('fixture', 'runtime', { type: 'list' });
  finishClose();
  await browser.revoke('fixture', 'runtime');
});

Given('a Pi worker without a browser owner', function (this: Worker) {
  start(this, 'runtime', undefined, false);
});

When('Pi advances to the next turn', function (this: Worker) {
  this.runtime.setGeneration('next-turn');
});

Then('ordinary commands succeed without restoring browser access', async function (this: Worker) {
  const { events, browser, pi } = this.bed;
  expect(events.at(-1)).toBe('pi.generation');
  expect(await this.runtime.request({ type: 'get_state' })).toMatchObject({ success: true });
  expect(browser.metadata('fixture').status).toBe('ended');
  await expect(browser.bot('fixture', 'next-turn', { type: 'list' })).rejects.toThrow(
    /unavailable/,
  );
  await pi.close();
});

Then(
  'Pi updates its credentials and handles commands without a browser generation',
  async function (this: Worker) {
    const { events, browser, pi } = this.bed;
    expect(events).toEqual(['pi.generation']);
    expect(browser.metadata('fixture').generation).toBeNull();
    expect(await this.runtime.request({ type: 'get_state' })).toMatchObject({ success: true });
    await pi.close();
  },
);
