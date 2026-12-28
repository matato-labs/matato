import { act, fireEvent, within } from '@testing-library/react';
import { expect } from 'expect';
import { Conversation } from '../../../src/ui/screens/conversation.tsx';
import { snapshot } from '../../support/ui/session.ts';
import { tickAsync, useClock } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';
import { controlSession } from '../../support/ui/socket.ts';

export async function repeatAFailedValidationAndNavigateAway() {
  const sockets = controlSession();
  const ui = renderUi(<Conversation id="trip" onMetadata={() => {}} />);
  act(() => sockets[0]!.emit({ type: 'snapshot', ...snapshot() }));
  useClock();
  const input = within(document.body).getByRole('textbox', { name: 'Message' });
  input.focus();
  fireEvent.change(input, { target: { value: 'a'.repeat(100_001) } });
  const submit = () => fireEvent.submit(input.closest('form')!);
  submit();
  expect(within(document.body).getByRole('alert').textContent).toContain('100 KB');
  expect(document.activeElement).toBe(input);
  await act(() => tickAsync(4000));
  submit();
  await act(() => tickAsync(4999));
  expect(within(document.body).getByRole('alert').textContent).toContain('100 KB');
  await act(() => tickAsync(1));
  expect(within(document.body).queryByRole('alert')).toBeNull();

  submit();
  expect(within(document.body).getByRole('alert')).toBeTruthy();
  ui.rerender(<Conversation id="other" onMetadata={() => {}} />);
  act(() => sockets[1]!.emit({ type: 'snapshot', ...snapshot() }));
}

export async function checkRepeatAFailedValidationAndNavigateAway() {
  expect(within(document.body).getByRole('textbox', { name: 'Message' })).toBeTruthy();
  expect(within(document.body).queryByRole('alert')).toBeNull();
}
