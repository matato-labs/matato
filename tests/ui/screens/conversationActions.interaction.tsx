import { act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { attachmentPrompt } from '../../../src/prompt.ts';
import { Conversation } from '../../../src/ui/screens/conversation.tsx';
import { openConversation, pendingResponse } from '../../support/ui/conversation.tsx';
import { snapshot, view } from '../../support/ui/session.ts';
import { mocks } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';
import { controlSession } from '../../support/ui/socket.ts';

function example<T extends object>(variants: T, key: string) {
  if (!Object.hasOwn(variants, key)) throw new Error('Unknown example: ' + key);
  return variants[key as keyof T];
}
export async function submitDroppedAndSelectedAttachments() {
  const response = pendingResponse();
  openConversation();
  const user = userEvent.setup({ document });
  const attach = within(document.body).getByRole('button', { name: 'Attach files' });
  const form = attach.closest('form')!;
  const picker = form.querySelector('input[type=file]') as HTMLInputElement;
  const openPicker = mocks.spyOn(picker, 'click');
  await user.click(attach);
  expect(openPicker).toHaveBeenCalledTimes(1);
  openPicker.mockRestore();

  await user.upload(picker, new File(['image bytes'], 'photo.jpeg'));
  expect(within(document.body).getByRole('button', { name: 'Remove photo.jpeg' })).toBeTruthy();

  fireEvent.drop(form, {
    dataTransfer: {
      files: [new File(['document'], 'report.pdf'), new File(['binary'], 'photo.heic')],
    },
  });
  expect(within(document.body).getByRole('alert').textContent).toContain('photo.heic');
  expect(within(form).queryByRole('alert')).toBeNull();
  expect(within(document.body).queryByRole('button', { name: 'Remove photo.heic' })).toBeNull();
  await user.click(within(document.body).getByRole('button', { name: 'Remove report.pdf' }));
  await user.click(within(document.body).getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(response.request).toHaveBeenCalledTimes(1));
  expect(JSON.parse(String(response.request.mock.calls[0]?.[1]?.body))).toEqual({
    type: 'prompt',
    message: '',
    attachments: [{ name: 'photo.jpeg', data: 'aW1hZ2UgYnl0ZXM=' }],
  });

  await act(async () =>
    response.resolve(
      new Response(
        JSON.stringify({
          error: 'The selected model does not support images.',
        }),
        { status: 422 },
      ),
    ),
  );
  expect(within(document.body).getByRole('alert').textContent).toContain('does not support images');
  expect(within(document.body).getByRole('button', { name: 'Remove photo.jpeg' })).toBeTruthy();
  await user.click(within(document.body).getByRole('button', { name: 'Remove photo.jpeg' }));
}

export async function checkSubmitDroppedAndSelectedAttachments() {
  expect(
    within(document.body).getByRole<HTMLButtonElement>('button', { name: 'Send' }).disabled,
  ).toBe(true);
}

export async function submitAPromptInAVariantConversation(variant: string) {
  const variants = {
    settled: 'settled',
    working: 'working',
  } as const;
  const status = example(variants, variant);

  const response = pendingResponse();
  const socket = openConversation(view({ status }));
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(input, '  Plan Berlin  ');
  const send = within(document.body).getByRole<HTMLButtonElement>('button', {
    name: status === 'working' ? 'Queue follow-up' : 'Send',
  });
  await user.click(send);
  expect(response.request).toHaveBeenCalledTimes(1);
  expect(response.request).toHaveBeenCalledWith('/api/ui/sessions/trip/command', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: status === 'working' ? 'follow_up' : 'prompt',
      message: 'Plan Berlin',
    }),
  });
  expect(input.disabled).toBe(false);
  expect(input.value).toBe('');
  expect(within(document.body).getByText('Plan Berlin')).toBeTruthy();
  if (status === 'settled') {
    expect(within(within(document.body).getByRole('log')).getByText('Working')).toBeTruthy();
    expect(within(document.body).queryByText('Ready for a task')).toBeNull();
  } else {
    expect(within(document.body).getByText('Up next')).toBeTruthy();
  }
  const transcript = within(document.body).getByRole('region', { name: 'Conversation transcript' });
  const message = within(document.body).getByText('Plan Berlin');
  await user.type(input, '{Enter}');
  fireEvent.submit(input.closest('form')!);
  expect(response.request).toHaveBeenCalledTimes(1);

  const latest = status === 'working' ? 'New draft 日本語 🧪\nsecond line' : '';
  if (latest) fireEvent.change(input, { target: { value: latest } });
  await act(async () => response.resolve(new Response(null, { status: 204 })));
  expect(socket.sent).toEqual([]);
  expect(input.value).toBe(latest);
  act(() => window.dispatchEvent(new Event('pagehide')));
  expect(localStorage.getItem('pi-draft:trip')).toBe(latest || null);
  expect(within(document.body).getByText('Plan Berlin')).toBe(message);
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 2,
      change: {
        fields: { status: 'working' },
        ...(status === 'settled'
          ? { messages: [{ role: 'user', content: 'Plan Berlin' }] }
          : {
              fields: {
                queue: { steering: [], followUp: ['Plan Berlin'] },
                queued_turns: [{ id: 'next', message: 'Plan Berlin' }],
              },
            }),
      },
    }),
  );
  expect(within(document.body).getAllByText('Plan Berlin')).toHaveLength(1);
  expect(within(document.body).getByRole('region', { name: 'Conversation transcript' })).toBe(
    transcript,
  );
  expect(within(document.body).getByRole('textbox', { name: 'Message' })).toBe(input);
  if (status === 'settled') {
    expect(within(document.body).getByText('Plan Berlin')).toBe(message);
    act(() =>
      socket.emit({
        type: 'change',
        sequence: 3,
        change: {
          fields: { status: 'settled' },
          messages: [{ role: 'assistant', content: 'Berlin is ready.' }],
        },
      }),
    );
    expect(within(transcript).getByText('Berlin is ready.')).toBeTruthy();
    expect(within(within(document.body).getByRole('log')).queryByText('Working')).toBeNull();
  }
}

export async function checkSubmitAPromptInAVariantConversation() {
  expect(within(document.body).queryByRole('alert')).toBeNull();
}

export async function submitWhileTheFirstTurnStarts() {
  const response = pendingResponse();
  const socket = openConversation();
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(input, 'Plan Berlin{Enter}');
  const message = within(document.body).getByText('Plan Berlin');
  const working = within(within(document.body).getByRole('log')).getByText('Working');

  act(() =>
    socket.emit({
      type: 'change',
      sequence: 2,
      change: {
        fields: {
          status: 'starting',
          queue: { steering: [], followUp: ['Plan Berlin', 'Visit museums'] },
          queued_turns: [
            { id: 'starting-trip', message: 'Plan Berlin' },
            { id: 'next-trip', message: 'Visit museums' },
          ],
        },
      },
    }),
  );
  expect(input.value).toBe('');
  expect(within(document.body).getAllByText('Plan Berlin')).toEqual([message]);
  expect(within(document.body).getByText('Visit museums')).toBeTruthy();
  expect(within(document.body).queryByText('Starting Pi…')).toBeNull();
  expect(within(within(document.body).getByRole('log')).getByText('Working')).toBe(working);
  expect(within(document.body).getByRole('textbox', { name: 'Message' })).toBe(input);
  await act(async () => response.resolve(new Response(null, { status: 204 })));

  act(() =>
    socket.emit({
      type: 'change',
      sequence: 3,
      change: {
        fields: {
          status: 'working',
          queue: { steering: [], followUp: ['Visit museums'] },
          queued_turns: [{ id: 'next-trip', message: 'Visit museums' }],
        },
        messages: [{ role: 'user', content: 'Plan Berlin' }],
      },
    }),
  );
  return { message, working };
}

export async function checkSubmitWhileTheFirstTurnStarts({
  message,
  working,
}: Awaited<ReturnType<typeof submitWhileTheFirstTurnStarts>>) {
  expect(within(document.body).getAllByText('Plan Berlin')).toEqual([message]);
  expect(within(within(document.body).getByRole('log')).getByText('Working')).toBe(working);
  expect(within(document.body).getByText('Visit museums')).toBeTruthy();
}

export async function retryAfterEditingARejectedDraft() {
  const response = pendingResponse();
  const socket = openConversation();
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(input, 'Original request{Enter}');
  const latest = '  Revised 日本語 🧪\nkeep this whitespace  ';
  fireEvent.change(input, { target: { value: latest } });
  await act(async () =>
    response.resolve(new Response(JSON.stringify({ error: 'Pi unavailable' }), { status: 503 })),
  );
  expect(within(document.body).getByRole('alert').textContent).toBe('Pi unavailable');
  expect(input.value).toBe(latest);
  expect(socket.sent).toEqual([]);
  act(() => window.dispatchEvent(new Event('pagehide')));
  expect(localStorage.getItem('pi-draft:trip')).toBe(latest);

  response.request.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await user.click(within(document.body).getByRole('button', { name: 'Send' }));
  expect(response.request).toHaveBeenCalledTimes(2);
  expect(response.request.mock.calls[1]).toEqual([
    '/api/ui/sessions/trip/command',
    expect.objectContaining({ body: JSON.stringify({ type: 'prompt', message: latest.trim() }) }),
  ]);
  expect(input.value).toBe('');
  expect(
    within(document.body).getAllByText(latest.trim(), { normalizer: (text) => text.trim() }),
  ).toHaveLength(1);
  act(() => window.dispatchEvent(new Event('pagehide')));
}

export async function checkRetryAfterEditingARejectedDraft() {
  expect(localStorage.getItem('pi-draft:trip')).toBeNull();
}

export async function piRejectsAnOptimisticSubmission() {
  const response = pendingResponse();
  openConversation();
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(input, '  Keep my request  {Enter}');
  expect(input.value).toBe('');
  expect(within(within(document.body).getByRole('log')).getByText('Working')).toBeTruthy();
  await act(async () =>
    response.resolve(new Response(JSON.stringify({ error: 'Pi unavailable' }), { status: 503 })),
  );
  expect(within(document.body).getByRole('alert').textContent).toContain('Pi unavailable');
  expect(input.value).toBe('  Keep my request  ');
  expect(within(within(document.body).getByRole('log')).queryByText('Working')).toBeNull();
  expect(within(within(document.body).getByRole('log')).queryByText('Keep my request')).toBeNull();
  act(() => window.dispatchEvent(new Event('pagehide')));
}

export async function checkPiRejectsAnOptimisticSubmission() {
  expect(localStorage.getItem('pi-draft:trip')).toBe('  Keep my request  ');
}

export async function piRejectsAPromptAfterHTTPAcceptance() {
  const response = pendingResponse();
  const socket = openConversation();
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(input, 'Plan Berlin{Enter}');
  await act(async () => response.resolve(new Response(null, { status: 204 })));
  expect(within(within(document.body).getByRole('log')).getByText('Working')).toBeTruthy();
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 2,
      change: { fields: { error: 'Pi rejected the prompt' } },
    }),
  );
  expect(within(document.body).getByRole('alert').textContent).toContain('Pi rejected');
  expect(input.value).toBe('Plan Berlin');
  expect(within(within(document.body).getByRole('log')).queryByText('Working')).toBeNull();
  expect(within(within(document.body).getByRole('log')).queryByText('Plan Berlin')).toBeNull();
  expect(
    within(document.body).getByRole<HTMLButtonElement>('button', { name: 'Send' }).disabled,
  ).toBe(false);

  response.request.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await user.click(within(document.body).getByRole('button', { name: 'Send' }));
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 3,
      change: {
        fields: { status: 'working', error: null },
        messages: [{ role: 'user', content: 'Plan Berlin' }],
      },
    }),
  );
  return { response };
}

export async function checkPiRejectsAPromptAfterHTTPAcceptance({
  response,
}: Awaited<ReturnType<typeof piRejectsAPromptAfterHTTPAcceptance>>) {
  expect(response.request).toHaveBeenCalledTimes(2);
  expect(within(document.body).getAllByText('Plan Berlin')).toHaveLength(1);
}

export async function retryAnAttachmentAfterVariant(variant: string) {
  const variants = {
    'notes.txt, HTTP first': ['notes.txt', 'HTTP first'],
    'notes.txt, Pi first': ['notes.txt', 'Pi first'],
    'map.png, Pi first': ['map.png', 'Pi first'],
  } as const;
  const [name, order] = example(variants, variant);

  const response = pendingResponse();
  const socket = openConversation();
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  const file = new File(['north'], name);
  const echo = (message: string) =>
    attachmentPrompt(message, [{ name, path: `/workspace/attachments/turn-123/1-${name}` }]);
  fireEvent.drop(input.closest('form')!, { dataTransfer: { files: [file] } });
  await user.type(input, '  Plan Berlin  {Enter}');
  await waitFor(() => expect(response.request).toHaveBeenCalledTimes(1));

  const latest = order === 'Pi first' ? '  Plan Munich  ' : '';
  if (latest) fireEvent.change(input, { target: { value: latest } });
  const accept = () => act(async () => response.resolve(new Response(null, { status: 204 })));
  if (order === 'HTTP first') await accept();

  // The dispatcher publishes the command error and editor hint separately.
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 2,
      change: { fields: { error: 'Pi rejected the prompt' } },
    }),
  );
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 3,
      change: {
        fields: {
          editor_text: {
            id: 'rejected',
            text: echo('Plan Berlin'),
          },
        },
      },
    }),
  );
  if (order === 'Pi first') await accept();

  expect(within(document.body).getByRole('alert').textContent).toContain('Pi rejected');
  expect(input.value).toBe(latest || '  Plan Berlin  ');
  expect(
    within(document.body).getByRole<HTMLButtonElement>('button', { name: `Remove ${name}` })
      .disabled,
  ).toBe(false);
  act(() => window.dispatchEvent(new Event('pagehide')));
  expect(localStorage.getItem('pi-draft:trip')).toBe(latest || '  Plan Berlin  ');

  response.request.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await user.click(within(document.body).getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(response.request).toHaveBeenCalledTimes(2));
  const retried = order === 'Pi first' ? 'Plan Munich' : 'Plan Berlin';
  expect(JSON.parse(String(response.request.mock.calls[1]?.[1]?.body))).toEqual({
    type: 'prompt',
    message: retried,
    attachments: [{ name, data: 'bm9ydGg=' }],
  });
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 4,
      change: {
        fields: { status: 'working', error: null },
        messages: [
          {
            role: 'user',
            content: echo(retried),
          },
        ],
      },
    }),
  );
  expect(within(document.body).queryByRole('button', { name: `Remove ${name}` })).toBeNull();
  expect(within(document.body).getAllByText(`Attachment: ${name}`)).toHaveLength(1);
  expect(
    within(within(document.body).getByRole('log')).queryByText('north', { exact: false }),
  ).toBeNull();
  expect(input.value).toBe('');
  await user.type(input, 'Next request');
}

export async function checkRetryAnAttachmentAfterVariant() {
  expect(
    within(document.body).getByRole<HTMLButtonElement>('button', { name: 'Queue follow-up' })
      .disabled,
  ).toBe(false);
}

export async function switchConversationsWithARejectedDocument() {
  const response = pendingResponse();
  const sockets = controlSession();
  const conversation = (id: string) => <Conversation key={id} id={id} onMetadata={() => {}} />;
  const ui = renderUi(conversation('trip'));
  act(() => sockets[0]!.emit({ type: 'snapshot', ...snapshot() }));
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  fireEvent.drop(input.closest('form')!, {
    dataTransfer: { files: [new File(['north'], 'notes.txt')] },
  });
  fireEvent.change(input, { target: { value: 'Plan Berlin' } });
  fireEvent.submit(input.closest('form')!);
  await waitFor(() => expect(response.request).toHaveBeenCalledTimes(1));
  fireEvent.change(input, { target: { value: '  Plan Munich instead  ' } });
  await act(async () => response.resolve(new Response(null, { status: 204 })));

  ui.rerender(conversation('other'));
  act(() => sockets[1]!.emit({ type: 'snapshot', ...snapshot() }));
  expect(
    within(document.body).getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value,
  ).toBe('');

  const rejected = attachmentPrompt('Plan Berlin', [
    { name: 'notes.txt', path: '/workspace/attachments/turn-123/1-notes.txt' },
  ]);
  const rejection = snapshot({
    view: view({
      error: 'Pi rejected the prompt',
      editor_text: { id: '1:rejected-trip-document', text: rejected },
    }),
  });
  const restored = `${rejected}\n\n  Plan Munich instead  `;
  for (const socketIndex of [2, 4]) {
    ui.rerender(conversation('trip'));
    act(() => sockets[socketIndex]!.emit({ type: 'snapshot', ...rejection }));
    expect(
      within(document.body).getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value,
    ).toBe(restored);
    ui.rerender(conversation('other'));
    expect(localStorage.getItem('pi-draft:trip')).toBe(restored);
  }

  ui.rerender(conversation('trip'));
  act(() => sockets[6]!.emit({ type: 'snapshot', ...rejection }));
  fireEvent.change(within(document.body).getByRole('textbox', { name: 'Message' }), {
    target: { value: '' },
  });
  ui.rerender(conversation('other'));
  expect(localStorage.getItem('pi-draft:trip')).toBeNull();

  ui.rerender(conversation('trip'));
  act(() => sockets[8]!.emit({ type: 'snapshot', ...rejection }));
}

export async function checkSwitchConversationsWithARejectedDocument() {
  expect(
    within(document.body).getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value,
  ).toBe('');
}

export async function aRepeatedPromptAppearsInFreshHistory() {
  const response = pendingResponse();
  const previous = [
    { role: 'user', content: 'Plan Berlin' },
    { role: 'assistant', content: 'Previous answer.' },
  ];
  const socket = openConversation(view({ messages: previous }));
  const user = userEvent.setup({ document });
  await user.type(
    within(document.body).getByRole('textbox', { name: 'Message' }),
    'Plan Berlin{Enter}',
  );
  expect(within(document.body).getAllByText('Plan Berlin')).toHaveLength(2);
  expect(within(within(document.body).getByRole('log')).getByText('Working')).toBeTruthy();
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 2,
      change: {
        fields: { status: 'working' },
        messages: [{ role: 'user', content: 'Plan Berlin' }],
      },
    }),
  );
  await act(async () => response.resolve(new Response(null, { status: 204 })));
  return { socket };
}

export async function checkARepeatedPromptAppearsInFreshHistory({
  socket,
}: Awaited<ReturnType<typeof aRepeatedPromptAppearsInFreshHistory>>) {
  expect(within(document.body).getAllByText('Plan Berlin')).toHaveLength(2);
  expect(within(within(document.body).getByRole('log')).getByText('Working')).toBeTruthy();
  expect(socket.sent).toEqual([]);
}

const museumAttachment = { name: 'hours.txt', path: '/workspace/attachments/turn-123/1-hours.txt' };

const restoredPrefix = `${attachmentPrompt('Visit museums', [museumAttachment])}\n\n`;

export async function theTranscriptEchoesACappedVariantSubmission(variant: string) {
  const variants = {
    'settled text': {
      visibleEcho: undefined,
      prompt: 'a'.repeat(25000),
      echo: 'a'.repeat(24000),
      status: 'settled' as const,
    },
    'working Unicode': {
      visibleEcho: undefined,
      prompt: '🧪'.repeat(7000),
      echo: '🧪'.repeat(6000),
      status: 'working' as const,
    },
    'working attachment': {
      prompt: restoredPrefix + 'a'.repeat(25000),
      echo: restoredPrefix + 'a'.repeat(24000 - restoredPrefix.length),
      status: 'working' as const,
      visibleEcho: `Visit museums Attachment: hours.txt ${'a'.repeat(24000 - restoredPrefix.length)}`,
    },
  } as const;
  const { prompt, echo, status, visibleEcho = echo } = example(variants, variant);

  const response = pendingResponse();
  const socket = openConversation(view({ status }));
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  fireEvent.change(input, { target: { value: prompt } });
  fireEvent.submit(input.closest('form')!);
  await act(async () => response.resolve(new Response(null, { status: 204 })));
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 2,
      change:
        status === 'settled'
          ? {
              fields: { status: 'settled' },
              messages: [
                { role: 'user', content: echo },
                { role: 'assistant', content: 'Done.' },
              ],
            }
          : {
              fields: {
                queue: { steering: [], followUp: [echo] },
                queued_turns: [{ id: 'long-turn', message: echo }],
              },
            },
    }),
  );
  expect(within(document.body).getAllByText(visibleEcho)).toHaveLength(1);
  fireEvent.change(input, { target: { value: 'Next request' } });
  return { status };
}

export async function checkTheTranscriptEchoesACappedVariantSubmission({
  status,
}: Awaited<ReturnType<typeof theTranscriptEchoesACappedVariantSubmission>>) {
  expect(
    within(document.body).getByRole<HTMLButtonElement>('button', {
      name: status === 'settled' ? 'Send' : 'Queue follow-up',
    }).disabled,
  ).toBe(false);
}
