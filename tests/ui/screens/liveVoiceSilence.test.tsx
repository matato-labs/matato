import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { api } from '../../../src/ui/api.ts';
import { openConversation, setupVoice } from '../../support/ui/liveCall.tsx';
import { pendingResponse } from '../../support/ui/conversation.tsx';
import { liveAudio } from '../../support/ui/voice.ts';

beforeEach(setupVoice);

it('checks an unpunctuated draft after one second and rechecks without new speech', async () => {
  const mic = liveAudio();
  openConversation();
  const { request } = pendingResponse();
  request.mockResolvedValueOnce(Response.json({ text: 'Find Berlin' }));
  vi.mocked(api.decide).mockResolvedValueOnce({ choice: 'wait' });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start voice call' })));
  mic.frames(0.06);
  mic.feed(0, 900);
  await screen.findByText('Find Berlin');
  expect(api.decide).not.toHaveBeenCalled();
  mic.feed(0, 150);
  await vi.waitFor(() => expect(api.decide).toHaveBeenCalledOnce());
  await screen.findByText('Sending message…', {}, { timeout: 2000 });
  expect(api.decide).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][1]?.body).toBe('{"message":"Find Berlin"}');
});
