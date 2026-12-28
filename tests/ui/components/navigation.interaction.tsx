import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import { expect } from 'expect';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../../src/ui/api.ts';
import { Automations, SessionSidebar } from '../../../src/ui/components/navigation.tsx';
import { automation, workspace } from '../../support/ui/fixtures.ts';
import { mocks } from '../../support/ui/interactions.ts';

export async function cancelAndThenConfirmAutomationRemoval() {
  const state = workspace();
  const { rerender } = render(<Automations state={state} />, { wrapper: MemoryRouter });
  const deleteAutomation = mocks.spyOn(api, 'deleteAutomation').mockImplementation(async (id) => {
    state.catalog.automations = state.catalog.automations.filter((job) => job.id !== id);
  });
  state.refresh = () => rerender(<Automations state={state} />);

  fireEvent.click(
    within(document.body).getByRole('button', { name: 'Delete automation Daily travel brief' }),
  );
  expect(within(document.body).getByText(/The conversation will be preserved/)).toBeTruthy();
  fireEvent.click(within(document.body).getByRole('button', { name: 'Cancel deletion' }));
  expect(deleteAutomation).not.toHaveBeenCalled();
  expect(state.catalog.automations).toEqual([automation()]);
  expect(within(document.body).getByRole('link', { name: 'Daily travel brief' })).toBeTruthy();
  expect(document.activeElement).toBe(
    within(document.body).getByRole('button', { name: 'Delete automation Daily travel brief' }),
  );

  fireEvent.click(
    within(document.body).getByRole('button', { name: 'Delete automation Daily travel brief' }),
  );
  fireEvent.click(
    within(document.body).getByRole('button', {
      name: 'Confirm deletion of automation Daily travel brief',
    }),
  );
  await within(document.body).findByText('Automation deleted. The conversation was preserved.');
  return { deleteAutomation };
}

export async function checkCancelAndThenConfirmAutomationRemoval({
  deleteAutomation,
}: Awaited<ReturnType<typeof cancelAndThenConfirmAutomationRemoval>>) {
  await waitFor(() =>
    expect(within(document.body).queryByRole('link', { name: 'Daily travel brief' })).toBeNull(),
  );
  expect(deleteAutomation).toHaveBeenCalledWith(1);
}

export async function repeatDeletionBeforeACatalogRefresh() {
  const state = workspace();
  const stored = new Map([[1, automation()]]);
  let complete = () => {};
  const response = new Promise<void>((resolve) => {
    complete = resolve;
  });
  const deleteAutomation = mocks.spyOn(api, 'deleteAutomation').mockImplementation(async (id) => {
    if (!stored.delete(id)) throw new Error('Automation not found');
    await response;
  });
  render(<Automations state={state} />, { wrapper: MemoryRouter });

  fireEvent.click(
    within(document.body).getByRole('button', { name: 'Delete automation Daily travel brief' }),
  );
  fireEvent.click(
    within(document.body).getByRole('button', {
      name: 'Confirm deletion of automation Daily travel brief',
    }),
  );
  const pending = within(document.body).getByRole('button', {
    name: 'Confirm deletion of automation Daily travel brief',
  }) as HTMLButtonElement;
  expect(pending.disabled).toBe(true);
  fireEvent.click(pending);
  expect(deleteAutomation).toHaveBeenCalledTimes(1);
  await act(async () => complete());
  await within(document.body).findByText('Automation deleted. The conversation was preserved.');
  expect(stored.size).toBe(0);

  const confirm = within(document.body).queryByRole('button', {
    name: 'Confirm deletion of automation Daily travel brief',
  });
  await act(async () => {
    if (confirm) fireEvent.click(confirm);
  });
  return { deleteAutomation };
}

export async function checkRepeatDeletionBeforeACatalogRefresh({
  deleteAutomation,
}: Awaited<ReturnType<typeof repeatDeletionBeforeACatalogRefresh>>) {
  expect(deleteAutomation).toHaveBeenCalledTimes(1);
  expect(within(document.body).queryByRole('link', { name: 'Daily travel brief' })).toBeNull();
  expect(
    within(document.body).queryByRole('button', { name: 'Delete automation Daily travel brief' }),
  ).toBeNull();
  expect(within(document.body).queryByRole('alert')).toBeNull();
}

export async function automationRemovalFailsInNavigation() {
  const state = workspace();
  const deleteAutomation = mocks
    .spyOn(api, 'deleteAutomation')
    .mockRejectedValueOnce(new Error('Offline'));
  render(<Automations state={state} />, { wrapper: MemoryRouter });

  fireEvent.click(
    within(document.body).getByRole('button', { name: 'Delete automation Daily travel brief' }),
  );
  fireEvent.click(
    within(document.body).getByRole('button', {
      name: 'Confirm deletion of automation Daily travel brief',
    }),
  );

  expect((await within(document.body).findByRole('alert')).textContent).toContain('Offline');
  expect(state.catalog.automations).toEqual([automation()]);
  expect(within(document.body).getByRole('link', { name: 'Daily travel brief' })).toBeTruthy();
  deleteAutomation.mockResolvedValueOnce();
  fireEvent.click(
    within(document.body).getByRole('button', {
      name: 'Confirm deletion of automation Daily travel brief',
    }),
  );
  await within(document.body).findByText('Automation deleted. The conversation was preserved.');
}

export async function checkAutomationRemovalFailsInNavigation() {
  expect(within(document.body).queryByRole('link', { name: 'Daily travel brief' })).toBeNull();
}

export async function addCategory() {
  const screen = within(document.body);
  const state = workspace();
  state.catalog.error = 'Could not refresh bots.';
  state.drawer.open = true;

  state.refresh = () => rerender(<SessionSidebar state={state} />);
  const { rerender } = render(<SessionSidebar state={state} />, { wrapper: MemoryRouter });
  mocks.spyOn(api, 'createBotGroup').mockImplementation(async (name) => {
    const group = { id: 2, name };
    state.catalog.groups = [...state.catalog.groups, group];
    return { group };
  });

  expect(screen.getByRole('link', { name: 'Create a bot' }).getAttribute('href')).toBe(
    '/agents/new',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
  const input = screen.getByRole('textbox', { name: 'Category name' });
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: '  Weekend trips  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  return { screen, state };
}

export async function checkAddCategory({ screen, state }: Awaited<ReturnType<typeof addCategory>>) {
  expect(await screen.findByRole('button', { name: 'Weekend trips' })).toBeTruthy();
  expect(state.catalog.groups).toEqual([
    { id: 1, name: 'Research' },
    { id: 2, name: 'Weekend trips' },
  ]);
  expect(screen.queryByRole('textbox', { name: 'Category name' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Add category' })).toBeTruthy();
}
