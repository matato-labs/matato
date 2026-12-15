import { BrowserService, type BrowserDriver } from '../../../src/domain/browser/index.ts';
import type { JsonValue, Session } from '../../../src/domain/sessions/index.ts';
import type {
  BrowserFrame,
  BrowserInput,
  BrowserServerMessage,
} from '../../../src/shared/browser.ts';

export function session(id = 'one'): Session {
  return {
    id,
    name: id,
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
}

export function held<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

export class Driver implements BrowserDriver {
  events: Array<string> = [];
  operation?: Promise<JsonValue>;
  sink?: Parameters<BrowserDriver['capture']>[1];
  targets: Array<string> = [];
  now = 1000;

  async list() {
    this.events.push('list');
    return { tools: [] };
  }
  async call() {
    this.events.push('call');
    return this.operation ?? {};
  }
  pages = [
    { targetId: 'target', title: 'Fixture', url: 'https://example.com/', botSelected: true },
    { targetId: 'popup', title: 'Popup', url: 'https://example.com/popup' },
  ];

  async closeTab() {}

  async openLink() {
    return 'popup';
  }

  async tabs() {
    return this.pages;
  }
  async releaseInputs() {
    this.events.push('release');
  }
  async input(_targetId: string, input: BrowserInput) {
    this.events.push(input.kind);
  }
  async close() {
    this.events.push('close');
  }
  sizes: Parameters<BrowserDriver['capture']>[0] = new Map();

  async capture(
    targets: Parameters<BrowserDriver['capture']>[0],
    sink: Parameters<BrowserDriver['capture']>[1],
  ) {
    this.targets = [...targets.keys()];
    this.sizes = targets;
    this.sink = sink;
  }
  frame(targetId = 'target') {
    this.sink?.({
      targetId,
      capturedAt: this.now,
      ...(this.sizes.get(targetId) ?? { width: 720, height: 1280 }),
      jpeg: 'AA==',
    });
  }
}

export function fixture() {
  const drivers: Array<Driver> = [];
  let sequence = 0;
  let now = 1000;
  let notify = () => {};
  const service = new BrowserService({
    workspaceId: 'fixture',
    now: () => now,
    secret: () => `secret-${++sequence}`,
    launch: async (_scope, changed) => {
      notify = changed;
      const driver = new Driver();
      drivers.push(driver);
      return driver;
    },
  });
  service.track(session(), 'g1');
  return {
    service,
    drivers,
    notify: () => notify(),
    advance: (ms: number) => {
      now += ms;
    },
  };
}

export function connect(service: BrowserService, id = 'one') {
  const messages: Array<BrowserServerMessage> = [];
  let accepts = true;
  let ended = false;
  const { token } = service.admission(id);
  const viewer = service.connect(
    id,
    token,
    (message) => {
      messages.push(message);
      return accepts;
    },
    () => {
      ended = true;
    },
  );
  return {
    viewer,
    messages,
    ended: () => ended,
    slow: () => {
      accepts = false;
    },
  };
}

export function frame(messages: Array<BrowserServerMessage>): BrowserFrame {
  const message = messages.findLast((message) => message.type === 'frame');
  if (!message || message.type !== 'frame') throw new Error('Missing frame');
  const { type: _type, ...result } = message;
  return result;
}

export function input(frame: BrowserFrame) {
  return {
    type: 'input' as const,
    generation: frame.generation,
    browserId: frame.browserId,
    targetId: frame.targetId,
    sequence: frame.sequence,
    scale: 0.5,
    offsetX: 12,
    offsetY: 8,
    input: { kind: 'text' as const, text: 'disposable fixture' },
  };
}
