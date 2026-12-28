import { act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { openConversation, pendingResponse } from '../../support/ui/conversation.tsx';
import { snapshot, view } from '../../support/ui/session.ts';

export async function editAndAbortAQueuedImage() {
  const response = pendingResponse();
  const user = userEvent.setup({ document });
  const message = 'Compare maps\n\nAttachment: map.png';
  const socket = openConversation(
    view({
      status: 'working',
      queue: { steering: [], followUp: [message, 'Visit museums'] },
      queued_turns: [
        { id: 'map', message, hasImages: true },
        { id: 'museum', message: 'Visit museums' },
      ],
    }),
  );
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(input, 'Latest draft');
  expect(
    within(document.body).getAllByRole('button', { name: 'Edit queued message' }),
  ).toHaveLength(1);
  expect(
    within(document.body).getAllByRole('button', { name: 'Cancel queued message' }),
  ).toHaveLength(2);
  expect(within(document.body).getByText(/Cannot edit queued images/)).toBeTruthy();
  expect(response.request).not.toHaveBeenCalled();

  await user.keyboard('{Escape}');
  expect(response.request).toHaveBeenCalledTimes(1);
  expect(response.request).toHaveBeenCalledWith(
    '/api/ui/sessions/trip/command',
    expect.objectContaining({ body: JSON.stringify({ type: 'abort' }) }),
  );
  await act(async () => response.resolve(new Response(null, { status: 204 })));
  await act(async () => socket.emit({ type: 'snapshot', ...snapshot({ sequence: 2 }) }));
  return { input, message };
}

export async function checkEditAndAbortAQueuedImage({
  input,
  message,
}: Awaited<ReturnType<typeof editAndAbortAQueuedImage>>) {
  expect(input.value).toBe(`${message}\n\nVisit museums\n\nLatest draft`);
  expect(within(document.body).getByText(/Reattach the queued images before sending/)).toBeTruthy();
}

export async function piRejectsAnAdmittedImageFollowup() {
  const response = pendingResponse();
  const socket = openConversation(view({ status: 'working' }));
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  fireEvent.drop(input.closest('form')!, {
    dataTransfer: { files: [new File(['north'], 'map.png')] },
  });
  fireEvent.change(input, { target: { value: 'Compare maps' } });
  fireEvent.submit(input.closest('form')!);
  await waitFor(() => expect(response.request).toHaveBeenCalledTimes(1));
  await act(async () => response.resolve(new Response(null, { status: 204 })));

  const message = 'Compare maps\n\nAttachment: map.png';
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 2,
      change: {
        fields: {
          queue: { steering: [], followUp: [message] },
          queued_turns: [{ id: 'map', message, hasImages: true }],
        },
      },
    }),
  );
  expect(within(document.body).queryByRole('button', { name: 'Remove map.png' })).toBeNull();
  fireEvent.change(input, { target: { value: 'Latest draft' } });
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 3,
      change: {
        fields: {
          error:
            'Pi rejected the prompt. Reattach the images before retrying if they are no longer attached.',
          queue: { steering: [], followUp: [] },
          queued_turns: [],
          editor_text: { id: '4:map', text: message, hasImages: true },
        },
      },
    }),
  );
  return { input, message };
}

export async function checkPiRejectsAnAdmittedImageFollowup({
  input,
  message,
}: Awaited<ReturnType<typeof piRejectsAnAdmittedImageFollowup>>) {
  expect(within(document.body).getByRole('alert').textContent).toContain(
    'Reattach the images before retrying',
  );
  expect(input.value).toBe(`${message}\n\nLatest draft`);
}

export async function editAQueuedTurnFromTheConversation() {
  const response = pendingResponse();
  const socket = openConversation(
    view({
      status: 'working',
      queue: { steering: [], followUp: ['Visit museums'] },
      queued_turns: [{ id: 'queued-trip', message: 'Visit museums' }],
    }),
  );
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(input, 'Original draft');
  await user.click(within(document.body).getByRole('button', { name: 'Edit queued message' }));
  expect(response.request).toHaveBeenCalledWith(
    '/api/ui/sessions/trip/queue/queued-trip',
    expect.objectContaining({ method: 'DELETE' }),
  );
  fireEvent.change(input, { target: { value: 'Latest draft' } });
  await act(async () => response.resolve(new Response(null, { status: 204 })));
  expect(input.value).toBe('Visit museums\n\nLatest draft');
  await act(async () =>
    socket.emit({
      type: 'snapshot',
      ...snapshot({ sequence: 2, view: view({ status: 'working' }) }),
    }),
  );
  return { input };
}

export async function checkEditAQueuedTurnFromTheConversation({
  input,
}: Awaited<ReturnType<typeof editAQueuedTurnFromTheConversation>>) {
  expect(document.activeElement).toBe(input);
  expect(within(document.body).queryByRole('button', { name: 'Edit queued message' })).toBeNull();
}

export async function answerADialogDuringARefresh() {
  const response = pendingResponse();
  const socket = openConversation();
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  input.focus();
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 2,
      change: { fields: { dialog: { id: 'budget', method: 'input', title: 'Travel budget' } } },
    }),
  );
  const user = userEvent.setup({ document });
  const answer = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Your response',
  });
  await user.type(answer, '200 EUR');
  await user.click(within(document.body).getByRole('button', { name: 'Send response' }));
  fireEvent.submit(answer.closest('form')!);
  expect(answer.disabled).toBe(true);
  expect(response.request).toHaveBeenCalledTimes(1);
  expect(response.request).toHaveBeenCalledWith(
    '/api/ui/sessions/trip/respond',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ type: 'extension_ui_response', id: 'budget', value: '200 EUR' }),
    }),
  );
  await act(async () => response.resolve(new Response(null, { status: 204 })));
  expect(socket.sent).toEqual([{ type: 'snapshot' }]);
  await act(async () =>
    socket.emit({ type: 'snapshot', ...snapshot({ sequence: 3, view: view() }) }),
  );
  return { input };
}

export async function checkAnswerADialogDuringARefresh({
  input,
}: Awaited<ReturnType<typeof answerADialogDuringARefresh>>) {
  expect(within(document.body).queryByRole('textbox', { name: 'Your response' })).toBeNull();
  expect(document.activeElement).toBe(input);
}
