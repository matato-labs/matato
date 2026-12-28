import { act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { mocked } from 'jest-mock';
import { WorkspaceSelector } from '../../../src/ui/components/workspaceSelector.tsx';
import { desktop } from '../../support/ui/desktop.ts';
import { renderUi } from '../../support/ui/mount.tsx';

export async function aComputerConnectionIsVariant(variant: string) {
  const variants = {
    rejected: 'rejected',
    reported: 'reported',
    cancelled: 'cancelled',
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const failure = variants[variant as keyof typeof variants];

  const bridge = desktop();
  const failed = {
    ...(await bridge.workspaces.state()),
    error: failure === 'cancelled' ? null : 'Office is offline.',
  };
  let complete!: () => void;
  mocked(bridge.workspaces.connect).mockImplementation(async () => {
    await new Promise<void>((resolve) => {
      complete = resolve;
    });
    if (failure === 'rejected') throw new Error(failed.error!);
    mocked(bridge.workspaces.state).mockResolvedValue(failed);
    return failed;
  });
  const user = userEvent.setup({ document });
  renderUi(<WorkspaceSelector />);
  await within(document.body).findByText('Current machine: Local.');
  const trigger = within(document.body).getByRole('button', { name: 'Switch machine' });
  await user.click(trigger);
  const office = within(document.body).getByRole<HTMLInputElement>('radio', {
    name: 'Office server',
  });
  await user.click(office);
  expect(office.matches(':disabled')).toBe(true);
  // jsdom does not blur disabled radios as Chromium does.
  document.body.tabIndex = -1;
  document.body.focus();
  document.body.removeAttribute('tabindex');
  expect(document.activeElement).toBe(document.body);
  await act(async () => complete());
  if (failure !== 'cancelled')
    expect((await within(document.body).findByRole('alert')).textContent).toBe(
      'Office is offline.',
    );
  else expect(within(document.body).queryByRole('alert')).toBeNull();
  await waitFor(() => expect(office.matches(':disabled')).toBe(false));
  expect(trigger.closest('details')?.open).toBe(true);
  expect(
    within(document.body).getByRole<HTMLInputElement>('radio', { name: 'Local' }).checked,
  ).toBe(true);
  expect(office.checked).toBe(false);
  expect(within(document.body).getByRole('status').textContent).toBe(
    failure === 'cancelled' ? 'Current machine: Local.' : 'Connection failed. Still using Local.',
  );
  expect(document.activeElement).toBe(within(document.body).getByRole('radio', { name: 'Local' }));
  await user.keyboard('{Escape}');
  return { trigger };
}

export async function checkAComputerConnectionIsVariant({
  trigger,
}: Awaited<ReturnType<typeof aComputerConnectionIsVariant>>) {
  expect(trigger.closest('details')?.open).toBe(false);
  expect(document.activeElement).toBe(trigger);
}

export async function focusLeavesTheSelectorDuringVariant(variant: string) {
  const variants = {
    'success after dismissal': { outcome: 'success', dismissed: true },
    'success while open': { outcome: 'success', dismissed: false },
    'failure after dismissal': { outcome: 'failure', dismissed: true },
    'failure while open': { outcome: 'failure', dismissed: false },
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const { outcome, dismissed } = variants[variant as keyof typeof variants];

  const bridge = desktop();
  const result = {
    ...(await bridge.workspaces.state()),
    loadedId: outcome === 'success' ? 'office' : 'local',
    error: outcome === 'failure' ? 'Office is offline.' : null,
  };
  let complete!: () => void;
  mocked(bridge.workspaces.connect).mockImplementation(async () => {
    await new Promise<void>((resolve) => {
      complete = resolve;
    });
    mocked(bridge.workspaces.state).mockResolvedValue(result);
    return result;
  });
  const user = userEvent.setup({ document });
  renderUi(
    <>
      <WorkspaceSelector />
      <textarea aria-label="Draft" />
    </>,
  );
  await within(document.body).findByText('Current machine: Local.');
  const trigger = within(document.body).getByRole('button', { name: 'Switch machine' });
  await user.click(trigger);
  await user.click(within(document.body).getByRole('radio', { name: 'Office server' }));
  if (dismissed) {
    trigger.focus();
    await user.keyboard('{Escape}');
    expect(trigger.closest('details')?.open).toBe(false);
  }
  const draft = within(document.body).getByRole('textbox', { name: 'Draft' });
  await user.click(draft);
  await act(async () => complete());
  return { trigger, draft, dismissed, outcome };
}

export async function checkFocusLeavesTheSelectorDuringVariant({
  trigger,
  draft,
  dismissed,
  outcome,
}: Awaited<ReturnType<typeof focusLeavesTheSelectorDuringVariant>>) {
  await waitFor(() => expect(trigger.getAttribute('aria-busy')).toBe('false'));
  expect(document.activeElement).toBe(draft);
  expect(trigger.closest('details')?.open).toBe(!dismissed && outcome === 'failure');
}

export async function switchMachine() {
  const screen = within(document.body);
  const bridge = desktop();
  const connected = { ...(await bridge.workspaces.state()), loadedId: 'office', local: false };
  let complete!: () => void;
  mocked(bridge.workspaces.connect).mockImplementation(async () => {
    await new Promise<void>((resolve) => {
      complete = resolve;
    });
    mocked(bridge.workspaces.state).mockResolvedValue(connected);
    return connected;
  });
  const user = userEvent.setup({ document });
  renderUi(<WorkspaceSelector />);
  await screen.findByText('Current machine: Local.');
  const trigger = screen.getByRole('button', { name: 'Switch machine' });
  await user.click(trigger);
  const local = screen.getByRole<HTMLInputElement>('radio', { name: 'Local' });
  const office = screen.getByRole<HTMLInputElement>('radio', { name: 'Office server' });
  expect(local.checked).toBe(true);
  expect(office.checked).toBe(false);
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByRole('link', { name: /manage/i })).toBeNull();
  await user.click(office);
  expect(bridge.workspaces.connect).toHaveBeenCalledTimes(1);
  expect(bridge.workspaces.connect).toHaveBeenCalledWith('office');
  expect(screen.getByRole('status').textContent).toBe(
    'Connecting to Office server… Still using Local.',
  );
  expect(local.matches(':disabled')).toBe(true);
  expect(office.matches(':disabled')).toBe(true);
  expect(local.checked).toBe(true);
  await user.click(local);
  expect(bridge.workspaces.connect).toHaveBeenCalledTimes(1);
  await act(async () => complete());

  return { screen, user, trigger };
}

export async function checkSwitchMachine({
  screen,
  user,
  trigger,
}: Awaited<ReturnType<typeof switchMachine>>) {
  await screen.findByText('Current machine: Office server.');
  expect(trigger.closest('details')?.open).toBe(false);
  expect(document.activeElement).toBe(trigger);
  await user.click(trigger);
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Office server' }).checked).toBe(true);
}

export async function showPendingMachine() {
  const screen = within(document.body);
  desktop({ pendingId: 'office' });
  renderUi(<WorkspaceSelector />);
  await screen.findByText('Connecting to Office server… Still using Local.');
  fireEvent.click(screen.getByRole('button', { name: 'Switch machine' }));

  return { screen };
}

export async function checkShowPendingMachine({
  screen,
}: Awaited<ReturnType<typeof showPendingMachine>>) {
  for (const radio of screen.getAllByRole('radio')) expect(radio.matches(':disabled')).toBe(true);
}

export async function retryDiscovery() {
  const screen = within(document.body);
  const bridge = desktop();
  mocked(bridge.workspaces.state).mockRejectedValue(new Error('Desktop service unavailable.'));
  renderUi(<WorkspaceSelector />);
  await screen.findByRole('alert');
  mocked(bridge.workspaces.state).mockResolvedValue({
    targets: [{ id: 'local', name: 'Local' }],
    loadedId: 'local',
    pendingId: null,
    local: true,
    error: null,
  });
  const user = userEvent.setup({ document });
  await user.click(screen.getByRole('button', { name: 'Switch machine' }));
  await user.click(screen.getByRole('button', { name: 'Retry workspace list' }));

  return { screen, bridge };
}

export async function checkRetryDiscovery({
  screen,
  bridge,
}: Awaited<ReturnType<typeof retryDiscovery>>) {
  await screen.findByRole('radio', { name: 'Local' });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(bridge.workspaces.state).toHaveBeenCalledTimes(2);
}
