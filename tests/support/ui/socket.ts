import { stubGlobal } from './globals.ts';

import type { SessionReadRequest, SnapshotEvent } from '../../../src/ui/apiTypes.ts';
import { snapshot } from './fixtures.ts';

/** Control delivery and reconnects while running the real session hook. */
export function controlSession(initial?: (url: string) => SnapshotEvent | undefined) {
  const sockets: Array<ControlledSocket> = [];

  class ControlledSocket {
    readyState = 1;
    onopen: (() => void) | null = null;
    onmessage: ((message: MessageEvent<string>) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    sent: Array<SessionReadRequest> = [];

    constructor(readonly url: string) {
      sockets.push(this);
      queueMicrotask(() => {
        if (this.readyState !== 1) return;
        this.onopen?.();
        const event = initial?.(url);
        if (event) this.emit(event);
      });
    }

    send(data: string) {
      this.sent.push(JSON.parse(data) as SessionReadRequest);
    }

    emit(event: SnapshotEvent) {
      // Deliver even after close to exercise the old connection's callback fence.
      this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(event) }));
    }

    close() {
      this.readyState = 3;
      this.onclose?.();
    }
  }

  stubGlobal('WebSocket', ControlledSocket);
  return sockets;
}

/** Seed the browser transport, not the session hook or rendered components. */
export function seedSession(event: SnapshotEvent = { type: 'snapshot', ...snapshot() }) {
  class SeededSocket {
    readyState = 1;
    onopen: (() => void) | null = null;
    onmessage: ((message: MessageEvent<string>) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    closed = false;

    constructor() {
      queueMicrotask(() => {
        if (this.closed) return;
        this.onopen?.();
        this.send();
      });
    }

    send() {
      queueMicrotask(() => {
        if (!this.closed)
          this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(event) }));
      });
    }

    close() {
      this.closed = true;
      this.readyState = 3;
    }
  }

  stubGlobal('WebSocket', SeededSocket);
}
