import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

import { api } from '../../../src/ui/api.ts';
import { Conversation } from '../../../src/ui/screens/conversation.tsx';
import { session, snapshot, view } from './fixtures.ts';
import { controlSession } from './socket.ts';

export function setupVoice() {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.spyOn(api, 'startCall').mockResolvedValue({ id: 'voice', decisions: true });
  vi.spyOn(api, 'endCall').mockResolvedValue();
  vi.spyOn(api, 'decide').mockResolvedValue({ choice: 'send' });
}

export function voiceSockets() {
  return controlSession((url) =>
    new URL(url).searchParams.get('session_id') === 'voice'
      ? { type: 'snapshot', ...snapshot({ metadata: session({ id: 'voice' }), view: view() }) }
      : undefined,
  );
}

export function openConversation() {
  const sockets = voiceSockets();
  render(<Conversation id="trip" onMetadata={() => {}} />, { wrapper: MemoryRouter });
  act(() => sockets[0].emit({ type: 'snapshot', ...snapshot({ view: view() }) }));
  return sockets;
}
