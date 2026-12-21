import type * as subject from '../../src/desktop/workspaceWindow.ts';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers/promises';

import { Given, Then, When } from '@cucumber/cucumber';
import esmock from 'esmock';
import { expect } from 'expect';
import { fn, type Mock } from 'jest-mock';

import type { registerWorkspaceIpc } from '../../src/desktop/workspaceIpc.ts';
import type { WorkspaceWindow } from '../../src/desktop/workspaceWindow.ts';
import { RemoteConnections } from '../../src/domain/desktopConnections/index.ts';
import type { RemotePreferences, WorkspaceState } from '../../src/shared/desktop.ts';

function electronMocks() {
  const loadUrl = fn(async (_url: string) => {});
  const setWindowOpenHandler = fn<Electron.WebContents['setWindowOpenHandler']>();
  const setPermissionRequestHandler = fn<Electron.Session['setPermissionRequestHandler']>();
  const setPermissionCheckHandler = fn<Electron.Session['setPermissionCheckHandler']>();
  const showMessageBox = fn(async () => ({ response: 0, checkboxChecked: false }));
  const openExternal = fn(async (_url: string) => {});

  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), {
      session: { setPermissionRequestHandler, setPermissionCheckHandler },
      getURL: () => loadUrl.mock.lastCall?.[0] ?? '',
      setWindowOpenHandler,
      stop() {},
    });

    loadURL = loadUrl;
    hide() {}
    show() {}
    focus() {}
    setTitle() {}
    isDestroyed() {
      return false;
    }
    isMinimized() {
      return false;
    }
  }

  const electron = {
    app: {
      getPath: () => '/tmp/matato-test-profile',
      setPath() {},
      requestSingleInstanceLock: () => true,
      on() {},
      async whenReady() {},
    },
    Menu: { setApplicationMenu() {} },
    dialog: { showMessageBox, showErrorBox() {} },
    shell: { openExternal },
    BrowserWindow,
  };

  return {
    electron,
    loadUrl,
    setWindowOpenHandler,
    setPermissionRequestHandler,
    setPermissionCheckHandler,
    showMessageBox,
    openExternal,
  };
}

async function desktopWindow() {
  const mocks = electronMocks();
  const windowModule = await esmock.strict<typeof subject>(
    '../../src/desktop/workspaceWindow.ts',
    import.meta.url,
    {},
    { electron: mocks.electron },
  );
  return { ...mocks, windowModule };
}

interface WindowScenario {
  desktop: Awaited<ReturnType<typeof desktopWindow>>;
  workspace: WorkspaceWindow;
  recover: Mock<() => void>;
  preventDefault: Mock<() => void>;
  decisions: Array<Electron.WindowOpenHandlerResponse>;
}

Given(
  /^the desktop window displays the (Office|Maintenance) workspace$/,
  async function (this: WindowScenario, name: string) {
    this.desktop = await desktopWindow();
    this.recover = fn();
    this.workspace = new this.desktop.windowModule.WorkspaceWindow('', () => {}, this.recover);
    await this.workspace.load(`https://${name.toLowerCase()}.example`, name, () => true);
  },
);

When(
  'the workspace opens HTTPS, HTTP and file links in new windows',
  function (this: WindowScenario) {
    const open = this.desktop.setWindowOpenHandler.mock.lastCall![0];
    this.decisions = [
      'https://guide.example/setup?mode=desktop#start',
      'http://guide.example/help',
      'file:///tmp/setup.html',
    ].map((url) =>
      open({
        url,
        frameName: '_blank',
        features: '',
        disposition: 'foreground-tab',
        referrer: { url: '', policy: 'no-referrer' },
      }),
    );
  },
);

Then('the desktop denies all three new windows', function (this: WindowScenario) {
  expect(this.decisions).toEqual([{ action: 'deny' }, { action: 'deny' }, { action: 'deny' }]);
});

Then('only the web links open in the browser without a prompt', function (this: WindowScenario) {
  expect(this.desktop.openExternal.mock.calls).toEqual([
    ['https://guide.example/setup?mode=desktop#start'],
    ['http://guide.example/help'],
  ]);
  expect(this.desktop.showMessageBox).not.toHaveBeenCalled();
});

Then('the desktop window still targets Office', function (this: WindowScenario) {
  expect(this.workspace.targetOrigin).toBe('https://office.example');
});

interface MediaScenario extends WindowScenario {
  sender: Electron.WebContents;
  request: NonNullable<Parameters<Electron.Session['setPermissionRequestHandler']>[0]>;
  check: NonNullable<Parameters<Electron.Session['setPermissionCheckHandler']>[0]>;
  reply: Mock<(allowed: boolean) => void>;
  officeOrigin: string;
}

const office = { isMainFrame: true, requestingUrl: 'https://office.example/chat' };
const other = { isMainFrame: true, requestingUrl: 'https://other.example/chat' };

When(
  'a subframe, a camera and another origin request microphone access',
  function (this: MediaScenario) {
    this.sender = this.workspace.contents!;
    this.request = this.desktop.setPermissionRequestHandler.mock.lastCall![0]!;
    this.check = this.desktop.setPermissionCheckHandler.mock.lastCall![0]!;
    this.officeOrigin = this.workspace.targetOrigin;
    this.reply = fn();
    const { sender, request, reply } = this;
    request(sender, 'media', reply, { ...office, isMainFrame: false, mediaTypes: ['audio'] });
    request(sender, 'media', reply, { ...office, mediaTypes: ['audio', 'video'] });
    request(sender, 'media', reply, {
      ...office,
      requestingUrl: 'https://other.example',
      mediaTypes: ['audio'],
    });
  },
);

Then('the desktop denies all three requests without prompting', function (this: MediaScenario) {
  expect(this.reply.mock.calls).toEqual([[false], [false], [false]]);
  expect(this.desktop.showMessageBox).not.toHaveBeenCalled();
});

Then('Office has no microphone permission', function (this: MediaScenario) {
  expect(
    this.check(this.sender, 'media', this.officeOrigin, { ...office, mediaType: 'audio' }),
  ).toBe(false);
});

When('I allow microphone access for the Office main frame', async function (this: MediaScenario) {
  this.desktop.showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
  await this.request(this.sender, 'media', this.reply, { ...office, mediaTypes: ['audio'] });
});

Then('Office can use the microphone but not the camera', function (this: MediaScenario) {
  expect(this.reply).toHaveBeenLastCalledWith(true);
  expect(
    this.check(this.sender, 'media', this.officeOrigin, { ...office, mediaType: 'audio' }),
  ).toBe(true);
  expect(
    this.check(this.sender, 'media', this.officeOrigin, { ...office, mediaType: 'video' }),
  ).toBe(false);
});

When('I load the Other workspace in the same window', async function (this: MediaScenario) {
  await this.workspace.load('https://other.example', 'Other', () => true);
});

Then('neither Office nor Other has microphone permission', function (this: MediaScenario) {
  expect(
    this.check(this.sender, 'media', this.officeOrigin, { ...office, mediaType: 'audio' }),
  ).toBe(false);
  expect(
    this.check(this.sender, 'media', this.workspace.targetOrigin, { ...other, mediaType: 'audio' }),
  ).toBe(false);
});

When('I decline the microphone request from Other', async function (this: MediaScenario) {
  await this.request(this.sender, 'media', this.reply, { ...other, mediaTypes: ['audio'] });
});

Then('the desktop denies the new microphone request', function (this: MediaScenario) {
  expect(this.reply).toHaveBeenLastCalledWith(false);
});

interface SwitchScenario {
  desktop: Awaited<ReturnType<typeof desktopWindow>>;
  preferences: RemotePreferences;
  targetOrigin: () => string;
  bridge: Parameters<typeof registerWorkspaceIpc>[3];
  result: WorkspaceState;
}

Given(
  'the desktop starts on Local with Office available to select',
  async function (this: SwitchScenario) {
    this.desktop = await desktopWindow();
    this.preferences = {
      activeId: 'local',
      remotes: [{ id: 'office', name: 'Office', origin: 'https://office.example' }],
    };
    const connections = new RemoteConnections({
      read: () => this.preferences,
      write: (value) => (this.preferences = value),
    });
    const registration = fn<typeof registerWorkspaceIpc>();
    await esmock.strict('../../src/desktop/main.ts', import.meta.url, {
      electron: this.desktop.electron,
      '../../src/desktop/workspaceWindow.ts': this.desktop.windowModule,
      '../../src/desktop/workspaceIpc.ts': { registerWorkspaceIpc: registration },
      '../../src/server/bootstrap.ts': {
        createApplication: () => ({
          start: async () => ({
            url: 'http://127.0.0.1:4000',
            services: { desktopConnections: connections },
          }),
        }),
      },
    });
    // Let the mocked app's ready callback and initial connection finish.
    await setImmediate();
    expect(registration).toHaveBeenCalled();
    [, this.targetOrigin, , this.bridge] = registration.mock.lastCall!;
    expect(await this.bridge.workspaces.state()).toMatchObject({
      loadedId: 'local',
      pendingId: null,
    });
  },
);

When('I switch to Office while its server is unavailable', async function (this: SwitchScenario) {
  this.desktop.loadUrl.mockRejectedValueOnce(new Error('Office is unavailable.'));
  this.result = await this.bridge.workspaces.connect('office');
});

Then(
  'the desktop reports the failure and opens Local connection settings',
  function (this: SwitchScenario) {
    expect(this.result).toMatchObject({ loadedId: 'local', pendingId: null, local: true });
    expect(this.result.error).toMatch(/could not connect.+local remains available/i);
    expect(this.desktop.loadUrl).toHaveBeenLastCalledWith(
      'http://127.0.0.1:4000/settings?section=connections',
    );
  },
);

Then('Local remains the saved workspace', function (this: SwitchScenario) {
  expect(this.preferences.activeId).toBe('local');
});

When('I retry the Office switch directly', async function (this: SwitchScenario) {
  this.result = await this.bridge.workspaces.connect('office');
});

Then('the desktop loads and saves Office without prompting', function (this: SwitchScenario) {
  expect(this.result).toMatchObject({
    loadedId: 'office',
    pendingId: null,
    local: false,
    error: null,
  });
  expect(this.targetOrigin()).toBe('https://office.example');
  expect(this.preferences.activeId).toBe('office');
  expect(this.desktop.showMessageBox).not.toHaveBeenCalled();
});

const inputs = {
  'an auto-repeat': { isAutoRepeat: true },
  'a key release': { type: 'keyUp' },
  'Ctrl+L': { shift: false },
  'Ctrl+Alt+Shift+L': { alt: true },
  'Shift+L': { control: false },
  'Ctrl+Cmd+Shift+L': { meta: true },
  'Ctrl+Shift+K': { key: 'K' },
  'Ctrl+Shift+L': { control: true, meta: false, key: 'L' },
  'Cmd+Shift+l': { control: false, meta: true, key: 'l' },
} satisfies Record<string, Partial<Electron.Input>>;

When(
  'the desktop receives {string} as recovery input',
  function (this: WindowScenario, key: keyof typeof inputs) {
    const input: Electron.Input = {
      type: 'keyDown',
      key: 'L',
      code: 'KeyL',
      isAutoRepeat: false,
      isComposing: false,
      location: 0,
      modifiers: ['control', 'shift'],
      shift: true,
      control: true,
      meta: false,
      alt: false,
      ...inputs[key],
    };
    this.preventDefault = fn();
    this.workspace.contents!.emit(
      'before-input-event',
      { preventDefault: this.preventDefault },
      input,
    );
  },
);

Then('the desktop ignores the recovery shortcut', function (this: WindowScenario) {
  expect(this.recover).not.toHaveBeenCalled();
  expect(this.preventDefault).not.toHaveBeenCalled();
});

Then('the desktop handles the recovery shortcut', function (this: WindowScenario) {
  expect(this.recover).toHaveBeenCalled();
  expect(this.preventDefault).toHaveBeenCalled();
});
