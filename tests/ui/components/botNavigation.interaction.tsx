import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { BotList } from '../../../src/ui/components/botNavigation.tsx';
import { groupedBotWorkspace } from '../../support/ui/fixtures.ts';
import { renderUi } from '../../support/ui/mount.tsx';

export async function toggleCategory() {
  const screen = within(document.body);
  const state = groupedBotWorkspace();
  renderUi(<BotList state={state} />);
  const user = userEvent.setup({ document });
  const category = screen.getByRole('button', { name: 'Research' });
  expect(category.textContent).toBe('Research');
  expect(category.getAttribute('aria-expanded')).toBe('true');
  expect(within(category).queryByText(/1/)).toBeNull();
  expect(screen.getByRole('link', { name: 'Research assistant — New answer' })).toBeTruthy();
  await user.click(category);
  expect(category.getAttribute('aria-expanded')).toBe('false');
  expect(document.getElementById(category.getAttribute('aria-controls')!)?.hidden).toBe(true);
  expect(screen.queryByRole('link', { name: 'Research assistant — New answer' })).toBeNull();
  expect(
    screen.getByRole('link', { name: 'Travel planner — Chief Technology Officer — Working' }),
  ).toBeTruthy();
  await user.keyboard('{Enter}');

  return { screen, category };
}

export async function checkToggleCategory({
  screen,
  category,
}: Awaited<ReturnType<typeof toggleCategory>>) {
  expect(category.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('link', { name: 'Research assistant — New answer' })).toBeTruthy();
}
