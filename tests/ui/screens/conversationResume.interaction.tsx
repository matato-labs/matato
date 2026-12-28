import { act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { openConversation, pendingResponse } from '../../support/ui/conversation.tsx';
import { snapshot, view } from '../../support/ui/session.ts';

export async function resumeAfterAnInterruptedAcceptedPrompt() {
  const response = pendingResponse();
  const socket = openConversation(view({ status: 'interrupted' }));
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(input, 'New task{Enter}');
  await act(async () => response.resolve(new Response(null, { status: 204 })));

  // Worker discovery and durable queue admission publish separate updates.
  act(() => socket.emit({ type: 'change', sequence: 2, change: { fields: { commands: [] } } }));
  expect(input.value).toBe('');
  act(() =>
    socket.emit({
      type: 'change',
      sequence: 3,
      change: {
        fields: {
          queue: { steering: [], followUp: ['New task'] },
          queued_turns: [{ id: 'accepted', message: 'New task' }],
        },
      },
    }),
  );
  return { input };
}

export async function checkResumeAfterAnInterruptedAcceptedPrompt({
  input,
}: Awaited<ReturnType<typeof resumeAfterAnInterruptedAcceptedPrompt>>) {
  expect(within(document.body).getByText('Up next').parentElement?.textContent).toContain(
    'New task',
  );
  expect(input.value).toBe('');
}

export async function olderWorkStartsBeforeAResumedQueueUpdate() {
  const response = pendingResponse();
  const socket = openConversation(
    view({
      status: 'interrupted',
      queue: { steering: [], followUp: ['Older task'] },
      queued_turns: [{ id: 'older', message: 'Older task' }],
    }),
  );
  const user = userEvent.setup({ document });
  const input = within(document.body).getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });

  await user.type(input, 'New task{Enter}');
  await act(async () => response.resolve(new Response(null, { status: 204 })));

  act(() =>
    socket.emit({
      type: 'snapshot',
      ...snapshot({
        sequence: 4,
        view: view({
          status: 'working',
          messages: [{ role: 'user', content: 'Older task' }],
          queue: { steering: [], followUp: ['New task'] },
          queued_turns: [{ id: 'accepted', message: 'New task' }],
        }),
      }),
    }),
  );

  expect(within(within(document.body).getByRole('log')).queryByText('New task')).toBeNull();
  expect(within(document.body).getByText('Up next').parentElement?.textContent).toContain(
    'New task',
  );
  expect(input.value).toBe('');
  await user.type(input, 'Another task');
}

export async function checkOlderWorkStartsBeforeAResumedQueueUpdate() {
  expect(
    within(document.body).getByRole<HTMLButtonElement>('button', { name: 'Queue follow-up' })
      .disabled,
  ).toBe(false);
}
