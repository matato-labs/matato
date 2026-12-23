import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { spyOn } from 'jest-mock';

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
  const start = spyOn(api, 'startCall').mockResolvedValue({ id: 'voice', decisions: true });
  const end = spyOn(api, 'endCall').mockResolvedValue();
  const decide = spyOn(api, 'decide').mockResolvedValue({ choice: 'send' });
  return () => {
    start.mockRestore();
    end.mockRestore();
    decide.mockRestore();
  };
}

export function voiceSockets() {
  return controlSession((url) =>
    new URL(url).searchParams.get('session_id') === 'voice'
      ? { type: 'snapshot', ...snapshot({ metadata: session({ id: 'voice' }), view: view() }) }
      : undefined,
  );
}

export function openConversation(initial = view()) {
  const sockets = voiceSockets();
  render(<Conversation id="trip" onMetadata={() => {}} />, { wrapper: MemoryRouter });
  act(() => sockets[0].emit({ type: 'snapshot', ...snapshot({ view: initial }) }));
  return sockets;
}
