import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { MemoryRouter } from 'react-router-dom';
import { Conversation } from '../../../src/ui/screens/conversation.tsx';
import { pendingResponse } from '../../support/ui/conversation.tsx';
import { tickAsync, useClock } from '../../support/ui/interactions.ts';
import { openConversation, setupVoice } from '../../support/ui/liveCall.tsx';
import { seedSession } from '../../support/ui/socket.ts';
import { liveAudio, microphone } from '../../support/ui/voice.ts';

export async function dictateIntoAnEditedDraft(cleanup: AsyncDisposableStack) {
  cleanup.defer(setupVoice());

  const mic = microphone();
  const response = pendingResponse();
  openConversation();
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  fireEvent.change(input, { target: { value: 'Plan' } });
  const toolbar = input.parentElement!;
  expect(toolbar.nextElementSibling).toBeNull();
  const dictate = within(toolbar).getByRole('button', {
    name: 'Dictate',
    description: /sends audio to your speech provider/i,
  });
  await userEvent.setup({ document }).click(dictate);
  expect(within(toolbar).getByRole('button', { name: 'Cancel dictation' })).toBeTruthy();
  await userEvent
    .setup({ document })
    .click(
      within(toolbar).getByRole('button', { name: 'Stop recording', description: /2 minutes/ }),
    );
  expect(within(document.body).getByRole('button', { name: 'Transcribing' })).toBeTruthy();
  expect(mic.stopTrack).toHaveBeenCalledTimes(1);
  const [path, upload] = response.request.mock.calls[0]!;
  expect(path).toBe('/api/ui/speech/transcriptions');
  expect(upload).toMatchObject({
    method: 'POST',
    headers: { 'Content-Type': 'audio/webm;codecs=opus' },
  });
  expect(upload?.body).toBeInstanceOf(Blob);
  expect(upload?.body).toHaveProperty('size', 11);

  fireEvent.change(input, { target: { value: 'Plan a trip to' } });
  await act(async () => response.resolve(Response.json({ text: 'Berlin.' })));
  return { input, response };
}

export async function checkDictateIntoAnEditedDraft({
  input,
  response,
}: Awaited<ReturnType<typeof dictateIntoAnEditedDraft>>) {
  expect(input.value).toBe('Plan a trip to Berlin.');
  expect(response.request).toHaveBeenCalledTimes(1);
  expect(
    within(within(document.body).getByRole('log')).queryByText('Plan a trip to Berlin.'),
  ).toBeNull();
}

export async function microphonePermissionOrTranscriptionSetupFails(cleanup: AsyncDisposableStack) {
  cleanup.defer(setupVoice());

  const mic = microphone();
  mic.getUserMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
  const response = pendingResponse();
  openConversation();
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  fireEvent.change(input, { target: { value: 'Existing plan' } });
  await userEvent
    .setup({ document })
    .click(within(document.body).getByRole('button', { name: 'Dictate' }));
  expect((await within(document.body).findByRole('alert')).textContent).toMatch(
    /allow microphone access/i,
  );
  expect(response.request).not.toHaveBeenCalled();
  expect(input.value).toBe('Existing plan');

  await userEvent
    .setup({ document })
    .click(within(document.body).getByRole('button', { name: 'Dictate' }));
  await userEvent
    .setup({ document })
    .click(await within(document.body).findByRole('button', { name: 'Stop recording' }));
  await act(async () =>
    response.resolve(
      Response.json({ error: 'Set OPENAI_API_KEY in Settings → Voice.' }, { status: 503 }),
    ),
  );
  return { input };
}

export async function checkMicrophonePermissionOrTranscriptionSetupFails({
  input,
}: Awaited<ReturnType<typeof microphonePermissionOrTranscriptionSetupFails>>) {
  expect(within(document.body).getByRole('alert').textContent).toMatch(/OPENAI_API_KEY/);
  expect(
    within(document.body).getByRole('link', { name: 'Open speech settings' }).getAttribute('href'),
  ).toBe('/settings/voice');
  expect(input.value).toBe('Existing plan');
}

export async function changeConversationsDuringTranscription(cleanup: AsyncDisposableStack) {
  cleanup.defer(setupVoice());

  microphone();
  const response = pendingResponse();
  seedSession();
  const conversation = (id: string) => <Conversation id={id} onMetadata={() => {}} />;
  const ui = render(conversation('trip'), { wrapper: MemoryRouter });
  fireEvent.change(await within(document.body).findByRole('textbox', { name: 'Message' }), {
    target: { value: 'My notes' },
  });
  await userEvent
    .setup({ document })
    .click(within(document.body).getByRole('button', { name: 'Dictate' }));
  await userEvent
    .setup({ document })
    .click(await within(document.body).findByRole('button', { name: 'Stop recording' }));

  ui.rerender(conversation('other'));
  expect(response.request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  await act(async () => response.resolve(Response.json({ text: 'Late transcript' })));
}

export async function checkChangeConversationsDuringTranscription() {
  expect(
    within(document.body).getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value,
  ).toBe('');
  expect(localStorage.getItem('pi-draft:trip')).toBe('My notes');
}

export async function microphonePermissionArrivesAfterCancellation(cleanup: AsyncDisposableStack) {
  cleanup.defer(setupVoice());

  const mic = microphone();
  let grant!: () => void;
  mic.getUserMedia.mockReturnValueOnce(
    new Promise((resolve) => {
      grant = () => resolve(mic.stream);
    }),
  );
  const response = pendingResponse();
  openConversation();
  await userEvent
    .setup({ document })
    .click(within(document.body).getByRole('button', { name: 'Dictate' }));
  await userEvent
    .setup({ document })
    .click(within(document.body).getByRole('button', { name: 'Cancel dictation' }));
  await act(async () => grant());
  expect(mic.stopTrack).toHaveBeenCalledTimes(1);
  const voice = liveAudio();
  voice.getUserMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
  await startVoice();
  expect(within(document.body).getByText(/Microphone access was denied/)).toBeTruthy();
  fireEvent.click(button('Resume voice'));
  act(() => window.dispatchEvent(new Event('pagehide')));
  await waitFor(() => expect(voice.stopTrack).toHaveBeenCalledTimes(1));
  return { response };
}

export async function checkMicrophonePermissionArrivesAfterCancellation({
  response,
}: Awaited<ReturnType<typeof microphonePermissionArrivesAfterCancellation>>) {
  expect(within(document.body).getByRole('button', { name: 'Dictate' })).toBeTruthy();
  expect(response.request).not.toHaveBeenCalled();
}

export async function dictationExceedsItsTimeAndSizeBudgets(cleanup: AsyncDisposableStack) {
  cleanup.defer(setupVoice());

  const mic = microphone();
  const response = pendingResponse();
  openConversation();
  useClock();
  const dictate = () =>
    act(async () => {
      fireEvent.click(within(document.body).getByRole('button', { name: 'Dictate' }));
    });

  await dictate();
  await act(async () => tickAsync(119_999));
  expect(within(document.body).getByRole('button', { name: 'Stop recording' })).toBeTruthy();
  expect(response.request).not.toHaveBeenCalled();
  await act(async () => tickAsync(1));
  expect(within(document.body).getByRole('button', { name: 'Transcribing' })).toBeTruthy();
  expect(mic.stopTrack).toHaveBeenCalledTimes(1);
  await act(async () => response.resolve(Response.json({ text: '' })));
  expect(within(document.body).getByRole('alert').textContent).toMatch(/no speech/i);

  await dictate();
  await act(async () => mic.chunk(new Blob([new Uint8Array(10 * 1024 * 1024 + 1)])));
  return { response, mic };
}

export async function checkDictationExceedsItsTimeAndSizeBudgets({
  response,
  mic,
}: Awaited<ReturnType<typeof dictationExceedsItsTimeAndSizeBudgets>>) {
  expect(within(document.body).getByRole('alert').textContent).toMatch(/10 MiB/);
  expect(response.request).toHaveBeenCalledTimes(1);
  expect(mic.stopTrack).toHaveBeenCalledTimes(2);
}

const button = (name: string) => within(document.body).getByRole('button', { name });

const click = (name: string) => act(async () => fireEvent.click(button(name)));

async function startVoice() {
  await click('Start voice call');
}

export async function audioSuspendsDuringMicrophoneSetup(cleanup: AsyncDisposableStack) {
  cleanup.defer(setupVoice());

  const mic = liveAudio();
  openConversation();
  let grant!: () => void;
  mic.getUserMedia.mockReturnValueOnce(
    new Promise((resolve) => {
      grant = () => resolve(mic.stream);
    }),
  );

  await startVoice();
  expect(within(document.body).getByText('Connecting')).toBeTruthy();
  mic.suspendAudio();
  expect(within(document.body).getByText(/Audio was interrupted/)).toBeTruthy();
  await act(async () => grant());
  return { mic };
}

export async function checkAudioSuspendsDuringMicrophoneSetup({
  mic,
}: Awaited<ReturnType<typeof audioSuspendsDuringMicrophoneSetup>>) {
  expect(mic.stopTrack).toHaveBeenCalledTimes(1);
}
