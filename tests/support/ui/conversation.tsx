import { act } from '@testing-library/react';
import { fn } from 'jest-mock';
import { stubGlobal } from './globals.ts';

import type { SessionView } from '../../../src/ui/apiTypes.ts';
import { Conversation } from '../../../src/ui/screens/conversation.tsx';
import { snapshot, view } from './session.ts';
import { renderUi } from './mount.tsx';
import { controlSession } from './socket.ts';

export function openConversation(current: SessionView = view()) {
  const sockets = controlSession();
  renderUi(<Conversation id="trip" onMetadata={() => {}} />);
  const socket = sockets[0]!;
  act(() => socket.emit({ type: 'snapshot', ...snapshot({ view: current }) }));
  return socket;
}

export function pendingResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });
  const request = fn<typeof fetch>().mockReturnValue(promise);
  stubGlobal('fetch', request);
  return { request, resolve };
}
