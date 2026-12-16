import { After, Given, When, Then } from '@cucumber/cucumber';
import { expect } from 'expect';
import { setImmediate } from 'node:timers/promises';

import {
  BrowserService,
  BrowserLaunchFailure,
  type BrowserDriver,
  type BrowserScope,
} from '../../../src/domain/browser/index.ts';
import type { JsonValue } from '../../../src/domain/sessions/index.ts';
import type { BrowserFrame } from '../../../src/shared/browser.ts';
import {
  connect,
  Driver,
  fixture,
  frame,
  held,
  input,
  session,
} from '../../support/browser/serviceFixture.ts';

async function eventually<T>(read: () => T, expected: T) {
  const deadline = Date.now() + 1000;
  while (read() !== expected && Date.now() < deadline) await setImmediate();
  expect(read()).toBe(expected);
}

function dialogDecision(displayed: BrowserFrame) {
  return {
    ...input(displayed),
    offsetY: -100,
    input: { kind: 'dialog' as const, dialogId: 1, accept: true },
  };
}

interface BrowserWorld {
  service: BrowserService;
  driver: Driver;
  notify: () => void;
  advance: (ms: number) => void;
  owner: ReturnType<typeof connect>;
  observer: ReturnType<typeof connect>;
  displayed: BrowserFrame;
  latest: BrowserFrame;
  decision: ReturnType<typeof dialogDecision>;
  answeringStarted: ReturnType<typeof held<void>>;
  response: ReturnType<typeof held<void>>;
  answering: Promise<void>;
  active: ReturnType<typeof held<JsonValue>>;
  operation: Promise<JsonValue>;
  token: string;
  firstLaunch: ReturnType<typeof held<BrowserDriver>>;
  scopes: Array<BrowserScope>;
  one: Promise<JsonValue>;
  two: Promise<JsonValue>;
  ended: Promise<void>;
  clean: boolean;
}

After<BrowserWorld>({ tags: '@domainBrowserService' }, async function () {
  await this.service?.close();
});

async function startBrowser(state: BrowserWorld) {
  const { service, drivers, advance, notify } = fixture();
  Object.assign(state, { service, advance, notify });
  await service.bot('one', 'g1', { type: 'list' });
  state.driver = drivers[0]!;
}

function useAdmission(state: BrowserWorld, id: string) {
  return state.service.connect(
    id,
    state.token,
    () => true,
    () => {},
  );
}

Given<BrowserWorld>('a running session browser', async function () {
  await startBrowser(this);
});

Given<BrowserWorld>('a running session browser with one viewer', async function () {
  await startBrowser(this);
  this.owner = connect(this.service);
});

Given<BrowserWorld>('a running session browser with two viewers', async function () {
  await startBrowser(this);
  this.owner = connect(this.service);
  this.observer = connect(this.service);
});

Given<BrowserWorld>('the browser viewer has displayed the first frame', async function () {
  const { service, driver, owner } = this;
  driver.frame();
  const displayed = frame(owner.messages);
  await service.message(owner.viewer, { type: 'displayed', ...displayed });
  this.displayed = displayed;
});

When<BrowserWorld>('the viewers request different browser sizes', async function () {
  await this.service.message(this.owner.viewer, { type: 'resize', width: 1400, height: 800 });
  await this.service.message(this.observer.viewer, { type: 'resize', width: 375, height: 680 });
});

Then<BrowserWorld>(
  "the browser uses the first viewer's size and rejects clicks on the previous layout",
  async function () {
    this.driver.frame();
    const next = frame(this.owner.messages);
    expect(next).toMatchObject({ width: 1400, height: 800 });
    await expect(
      this.service.message(this.owner.viewer, {
        ...input(this.displayed),
        input: { kind: 'pointer', x: 150, y: 120, action: 'down', button: 'left' },
      }),
    ).rejects.toThrow('Browser viewport changed');
  },
);

When<BrowserWorld>('the first browser viewer hides the panel', async function () {
  await this.service.message(this.owner.viewer, { type: 'visible', visible: false });
});

Then<BrowserWorld>("the browser uses the remaining viewer's size", function () {
  this.driver.frame();
  expect(frame(this.observer.messages)).toMatchObject({ width: 375, height: 680 });
});

When<BrowserWorld>('the browser opens a confirmation dialog', async function () {
  const { driver, displayed } = this;
  let dialogId = 1;
  const answeringStarted = held<void>();
  const response = held<void>();
  this.answeringStarted = answeringStarted;
  this.response = response;
  const tabs = driver.tabs.bind(driver);
  driver.tabs = async () =>
    (await tabs()).map((tab) =>
      tab.targetId === 'target' && dialogId
        ? {
            ...tab,
            dialog: {
              id: dialogId,
              type: 'confirm' as const,
              message: 'Fixture confirmation',
              defaultValue: '',
            },
          }
        : tab,
    );
  driver.input = async (_target, operation) => {
    driver.events.push(operation.kind);
    if (operation.kind !== 'dialog' || operation.dialogId !== dialogId)
      throw new Error('No matching fixture dialog');
    if (dialogId === 1) {
      answeringStarted.resolve();
      await response.promise;
    }
    dialogId = dialogId === 1 ? 2 : 0;
  };
  this.notify();
  this.decision = dialogDecision(displayed);
});

Then<BrowserWorld>(
  'the browser metadata and viewer state identify the confirmation',
  async function () {
    const { service, owner } = this;
    await eventually(
      () => service.metadata('one').tabs[0]?.dialog?.message,
      'Fixture confirmation',
    );
    expect(owner.messages.findLast((message) => message.type === 'state')).toMatchObject({
      state: { tabs: [{ dialog: { type: 'confirm' } }, {}] },
    });
  },
);

When<BrowserWorld>('the displayed browser frame ages by {int} milliseconds', function (ms: number) {
  this.advance(ms);
});

Then<BrowserWorld>(
  'the browser rejects ordinary input, an observer decision and a forged browser ID',
  async function () {
    const { service, owner, observer, displayed, decision } = this;
    await expect(service.message(owner.viewer, input(displayed))).rejects.toThrow(/Stale/);
    await expect(service.message(observer.viewer, decision)).rejects.toThrow(/frame/);
    await expect(
      service.message(owner.viewer, { ...decision, browserId: 'forged' }),
    ).rejects.toThrow(/Stale/);
  },
);

When<BrowserWorld>('the viewer starts answering the first browser dialog', async function () {
  const { service, owner, decision, answeringStarted } = this;
  this.answering = service.message(owner.viewer, decision);
  await answeringStarted.promise;
});

Then<BrowserWorld>('the browser rejects a duplicate decision', async function () {
  const { service, owner, decision } = this;
  await expect(service.message(owner.viewer, decision)).rejects.toThrow(/Stale browser dialog/);
});

When<BrowserWorld>('the first browser decision completes', async function () {
  const { response, answering } = this;
  response.resolve();
  await answering;
});

Then<BrowserWorld>(
  'the second dialog replaces the first and rejects the old decision',
  async function () {
    const { service, owner, decision } = this;
    expect(service.metadata('one').tabs[0]?.dialog?.id).toBe(2);
    await expect(service.message(owner.viewer, decision)).rejects.toThrow(/Stale browser dialog/);
    expect(service.metadata('one')).toMatchObject({
      status: 'watching',
      tabs: [{ dialog: { id: 2 } }, {}],
    });
  },
);

When<BrowserWorld>('the viewer accepts the second browser dialog', async function () {
  const { service, owner, decision } = this;
  await service.message(owner.viewer, { ...decision, input: { ...decision.input, dialogId: 2 } });
});

Then<BrowserWorld>('the browser has no current dialog', function () {
  const { service } = this;
  expect(service.metadata('one').tabs[0]?.dialog).toBeUndefined();
});

When<BrowserWorld>('the viewer displays a fresh browser frame', async function () {
  const { service, driver, owner } = this;
  driver.now += 4000;
  driver.frame();
  const latest = frame(owner.messages);
  await service.message(owner.viewer, { type: 'displayed', ...latest });
  this.latest = latest;
});

Then<BrowserWorld>(
  'the old decision still fails and the browser remains available to the bot',
  async function () {
    const { service, owner, latest, decision } = this;
    await expect(
      service.message(owner.viewer, { ...decision, sequence: latest.sequence }),
    ).rejects.toThrow(/Stale browser dialog/);
    expect(service.metadata('one').status).toBe('watching');
    await service.bot('one', 'g1', { type: 'list' });
    expect(service.metadata('one').status).toBe('watching');
  },
);

Given<BrowserWorld>('the bot click can finish only when the browser closes', function () {
  const { driver } = this;
  this.active = held<JsonValue>();
  driver.close = async () => {
    driver.events.push('close');
    this.active.resolve({});
  };
});

Given<BrowserWorld>('a bot click is in progress in the session browser', async function () {
  const { service, driver } = this;
  this.active ??= held<JsonValue>();
  driver.operation = this.active.promise;
  this.operation = service.bot('one', 'g1', {
    type: 'call',
    name: 'browser_click',
    arguments: {},
  });
  await eventually(() => driver.events.includes('call'), true);
});

When<BrowserWorld>('the viewer types into the displayed browser frame', async function () {
  const { service, owner, displayed } = this;
  await service.message(owner.viewer, input(displayed));
});

Then<BrowserWorld>('the browser receives text while the bot is busy', function () {
  const { service, driver } = this;
  expect(driver.events).toContain('text');
  expect(service.metadata('one').status).toBe('watching');
});

When<BrowserWorld>('the bot finishes its click and lists browser tools', async function () {
  const { service, active, operation } = this;
  active.resolve({ content: [] });
  await operation;
  await service.bot('one', 'g1', { type: 'list' });
});

When<BrowserWorld>('the session browser viewer disconnects', async function () {
  const { service, owner } = this;
  await service.disconnect(owner.viewer);
});

Then<BrowserWorld>(
  'the browser releases inputs and the bot can still list tools',
  async function () {
    const { service, driver } = this;
    expect(driver.events.at(-1)).toBe('release');
    await service.bot('one', 'g1', { type: 'list' });
  },
);

When<BrowserWorld>('the browser sends its first frame', function () {
  const { driver, owner } = this;
  driver.frame();
  this.displayed = frame(owner.messages);
});

Then<BrowserWorld>('the browser rejects input before display', async function () {
  const { service, owner, displayed } = this;
  await expect(service.message(owner.viewer, input(displayed))).rejects.toThrow();
});

When<BrowserWorld>(
  'the viewer displays the first browser frame and receives a second',
  async function () {
    const { service, driver, owner, displayed } = this;
    await service.message(owner.viewer, { type: 'displayed', ...displayed });
    driver.frame();
    this.latest = frame(owner.messages);
  },
);

Then<BrowserWorld>('the browser still accepts input for the first frame', async function () {
  const { service, owner, displayed } = this;
  await service.message(owner.viewer, input(displayed)); // The newer frame is not displayed yet.
});

When<BrowserWorld>('the viewer displays the second browser frame', async function () {
  const { service, owner, latest } = this;
  await service.message(owner.viewer, { type: 'displayed', ...latest });
});

Then<BrowserWorld>(
  'the browser rejects the old frame, a different target and an invalid scale',
  async function () {
    const { service, owner, displayed, latest } = this;
    await expect(service.message(owner.viewer, input(displayed))).rejects.toThrow();
    await expect(
      service.message(owner.viewer, { type: 'displayed', ...displayed }),
    ).rejects.toThrow();
    await expect(
      service.message(owner.viewer, { ...input(latest), targetId: 'popup' }),
    ).rejects.toThrow();
    await expect(service.message(owner.viewer, { ...input(latest), scale: NaN })).rejects.toThrow();
  },
);

Then<BrowserWorld>(
  'the browser rejects expired input and has received text only once',
  async function () {
    const { service, driver, owner, latest } = this;
    await expect(service.message(owner.viewer, input(latest))).rejects.toThrow();
    expect(driver.events.filter((event) => event === 'text')).toHaveLength(1);
  },
);

When<BrowserWorld>('the session browser viewer hides the browser', async function () {
  const { service, owner } = this;
  await service.message(owner.viewer, { type: 'visible', visible: false });
});

Then<BrowserWorld>('browser capture stops without closing the browser', function () {
  const { service, driver } = this;
  expect(driver.targets).toEqual([]);
  expect(driver.events).not.toContain('close');
  expect(service.metadata('one').status).toBe('watching');
});

When<BrowserWorld>('the session browser viewer shows the browser', async function () {
  const { service, owner } = this;
  await service.message(owner.viewer, { type: 'visible', visible: true });
});

Then<BrowserWorld>('browser capture follows the bot tab', function () {
  const { driver } = this;
  expect(driver.targets).toEqual(['target']);
});

Then<BrowserWorld>('browser capture stops and the browser remains available', function () {
  const { service, driver } = this;
  expect(driver.targets).toEqual([]);
  expect(service.metadata('one').status).toBe('watching');
});

Given<BrowserWorld>('a browser admission is issued for the session', function () {
  const { service } = this;
  this.token = service.admission('one').token;
});

Then<BrowserWorld>(
  'using it for another session fails and consumes the browser admission',
  function () {
    expect(() => useAdmission(this, 'other')).toThrow();
    expect(() => useAdmission(this, 'one')).toThrow();
  },
);

When<BrowserWorld>('a new browser admission ages by 30 seconds', function () {
  const { service } = this;
  this.token = service.admission('one').token;
  this.advance(30_000);
});

Then<BrowserWorld>('the session browser rejects the pending admission', function () {
  expect(() => useAdmission(this, 'one')).toThrow();
});

When<BrowserWorld>('two viewers join the session browser', function () {
  const { service } = this;
  this.owner = connect(service);
  this.observer = connect(service);
});

Then<BrowserWorld>('the session browser rejects a third viewer', function () {
  const { service } = this;
  expect(() => connect(service)).toThrow();
});

When<BrowserWorld>('the session browser generation changes', function () {
  const { service } = this;
  service.track(session(), 'g2');
});

Then<BrowserWorld>('the original browser viewer has disconnected', function () {
  const { owner } = this;
  expect(owner.ended()).toBe(true);
});

Then<BrowserWorld>('the browser rejects the old bot generation', async function () {
  const { service } = this;
  await expect(service.bot('one', 'g1', { type: 'list' })).rejects.toThrow();
});

When<BrowserWorld>('the new bot generation lists browser tools', async function () {
  const { service } = this;
  await service.bot('one', 'g2', { type: 'list' });
});

Then<BrowserWorld>('the old browser is closed and the new generation is watching', function () {
  const { service, driver } = this;
  expect(driver.events).toContain('close');
  expect(service.metadata('one')).toMatchObject({ generation: 'g2', status: 'watching' });
});

When<BrowserWorld>('the browser viewer selects the popup', async function () {
  const { service, owner } = this;
  await service.message(owner.viewer, { type: 'select', targetId: 'popup' });
});

Then<BrowserWorld>('only browser capture switches to the popup', function () {
  const { driver } = this;
  expect(driver.events).toEqual(['list']);
  expect(driver.targets).toEqual(['popup']);
});

When<BrowserWorld>('the viewer displays one popup frame and drops the next', async function () {
  const { service, driver, owner } = this;
  driver.frame('popup');
  const displayed = frame(owner.messages);
  await service.message(owner.viewer, { type: 'displayed', ...displayed });
  owner.slow();
  driver.frame('popup');
  this.latest = frame(owner.messages);
  this.displayed = displayed;
});

Then<BrowserWorld>(
  'the browser rejects display and input for the newer dropped frame',
  async function () {
    const { service, owner, displayed, latest } = this;
    expect(latest.sequence).toBeGreaterThan(displayed.sequence);
    await expect(service.message(owner.viewer, { type: 'displayed', ...latest })).rejects.toThrow();
    await expect(service.message(owner.viewer, input(latest))).rejects.toThrow();
  },
);

Then<BrowserWorld>('the browser viewer receives a popup frame', function () {
  const { driver, owner } = this;
  driver.frame('popup');
  expect(frame(owner.messages).targetId).toBe('popup');
});

When<BrowserWorld>('the watched browser popup closes', function () {
  const { driver } = this;
  driver.pages = driver.pages.filter((page) => page.targetId !== 'popup');
});

Then<BrowserWorld>(
  'the browser returns the connected viewer to the bot tab without bot work',
  async function () {
    const { service, driver, owner } = this;
    expect((await service.inspect('one')).status).toBe('watching');
    expect(owner.messages.at(-1)).toMatchObject({ type: 'state', targetId: 'target' });
    expect(driver.targets).toEqual(['target']);
    driver.frame('target');
    expect(frame(owner.messages).targetId).toBe('target');
    expect(owner.ended()).toBe(false);
    expect(driver.events).toEqual(['list']);
  },
);

Given<BrowserWorld>('three browser sessions with the first launch blocked', function () {
  const first = held<BrowserDriver>();
  const scopes: Array<BrowserScope> = [];
  const service = new BrowserService({
    workspaceId: 'fixture',
    now: Date.now,
    secret: () => crypto.randomUUID(),
    launch: async (scope) => {
      scopes.push(scope);
      return scopes.length === 1 ? first.promise : new Driver();
    },
  });
  service.track(session(), 'g1');
  service.track(session('two'), 'g2');
  service.track(session('three'), 'g3');
  this.firstLaunch = first;
  this.scopes = scopes;
  this.service = service;
});

When<BrowserWorld>('the first two sessions request browsers', function () {
  const { service } = this;
  this.one = service.bot('one', 'g1', { type: 'list' });
  this.two = service.bot('two', 'g2', { type: 'list' });
});

Then<BrowserWorld>(
  'browser capacity excludes the third session and only one launch has started',
  async function () {
    const { service, scopes } = this;
    await expect(service.bot('three', 'g3', { type: 'list' })).rejects.toThrow(/capacity/);
    expect(service.metadata('three')).toMatchObject({
      status: 'unsupported',
      unavailableReason: 'capacity',
    });
    expect(scopes).toHaveLength(1);
  },
);

When<BrowserWorld>('the first browser launch completes', async function () {
  const { one, two, firstLaunch } = this;
  firstLaunch.resolve(new Driver());
  await Promise.all([one, two]);
});

Then<BrowserWorld>('both sessions receive distinct browsers in request order', function () {
  const { scopes } = this;
  expect(scopes.map((scope) => scope.sessionId)).toEqual(['one', 'two']);
  expect(scopes[0]!.browserId).not.toBe(scopes[1]!.browserId);
});

When<BrowserWorld>(
  'the first session releases its browser and the third retries',
  async function () {
    const { service } = this;
    await service.revoke('one', 'g1');
    await service.bot('three', 'g3', { type: 'list' });
  },
);

Then<BrowserWorld>('the third session has a browser with no capacity error', function () {
  const { service } = this;
  expect(service.metadata('three').status).toBe('watching');
  expect(service.metadata('three').unavailableReason).toBeUndefined();
});

When<BrowserWorld>('browser capture fails as the viewer hides the browser', async function () {
  const { service, driver, owner } = this;
  driver.capture = async () => {
    throw new Error('fixture page details');
  };
  await service.message(owner.viewer, { type: 'visible', visible: false });
});

Then<BrowserWorld>('the browser reports a crash and disconnects the viewer', async function () {
  const { service, owner } = this;
  await eventually(() => service.metadata('one').status, 'crashed');
  expect(owner.ended()).toBe(true);
});

Then<BrowserWorld>(
  'the failed browser generation is unavailable without exposing page errors',
  async function () {
    const { service, owner } = this;
    await expect(service.bot('one', 'g1', { type: 'list' })).rejects.toThrow(
      /generation unavailable/,
    );
    expect(JSON.stringify(owner.messages)).not.toContain('fixture page details');
  },
);

Then<BrowserWorld>('shutdown closes the failed browser', async function () {
  const { service, driver } = this;
  await service.close();
  expect(driver.events).toContain('close');
});

When<BrowserWorld>('the session browser is revoked during the click', function () {
  const { service } = this;
  this.ended = service.revoke('one', 'g1');
});

Then<BrowserWorld>('the browser ends the click and clears its tabs', async function () {
  const { service, operation, ended } = this;
  await expect(operation).rejects.toThrow(/ended/);
  await ended;
  expect(service.metadata('one')).toMatchObject({ status: 'ended', tabs: [] });
});

Given<BrowserWorld>('two browser sessions waiting on a blocked launch', function () {
  const first = held<BrowserDriver>();
  const service = new BrowserService({
    workspaceId: 'fixture',
    now: Date.now,
    secret: () => crypto.randomUUID(),
    launch: () => first.promise,
  });
  service.track(session(), 'g1');
  service.track(session('two'), 'g2');
  this.firstLaunch = first;
  this.service = service;
});

When<BrowserWorld>(
  'the second browser request is revoked before the first launch completes',
  function () {
    const { service, firstLaunch } = this;
    this.ended = service.revoke('two', 'g2');
    firstLaunch.resolve(new Driver());
  },
);

Then<BrowserWorld>(
  'the first browser starts and the queued request fails without blocking revocation',
  async function () {
    const { one, two, ended } = this;
    await one;
    await expect(two).rejects.toThrow();
    await ended;
  },
);

Given<BrowserWorld>('a session whose browser launch and cleanup both fail', function () {
  this.clean = false;
  const service = new BrowserService({
    workspaceId: 'fixture',
    now: Date.now,
    secret: () => crypto.randomUUID(),
    launch: async () => {
      throw new BrowserLaunchFailure(async () => {
        if (!this.clean) throw new Error('fixture cleanup failed');
      });
    },
  });
  service.track(session(), 'g1');
  this.service = service;
});

When<BrowserWorld>('the bot requests the unavailable browser', async function () {
  const { service } = this;
  await expect(service.bot('one', 'g1', { type: 'list' })).rejects.toThrow();
});

Then<BrowserWorld>('browser shutdown reports the unresolved cleanup', async function () {
  const { service } = this;
  await expect(service.close()).rejects.toThrow(/cleanup/);
});

When<BrowserWorld>('browser cleanup becomes possible', function () {
  this.clean = true;
});

Then<BrowserWorld>('browser shutdown succeeds on retry', async function () {
  const { service } = this;
  await service.close();
});
