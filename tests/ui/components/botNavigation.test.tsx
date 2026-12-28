// @vitest-environment jsdom
import { screen } from '@testing-library/react';

import { expect, it } from 'vitest';

import { BotList } from '../../../src/ui/components/botNavigation.tsx';
import { groupedBotWorkspace, workspace } from '../../support/ui/fixtures.ts';
import { renderUi, staticUi } from '../../support/ui/render.tsx';

it('renders selected, working, unread, grouped and archived bots and collapses name-only categories', () => {
  const state = groupedBotWorkspace();
  expect(staticUi(<BotList state={state} />)).toMatchSnapshot();
});

it('renders empty categories', () => {
  const state = workspace({ selected: undefined, selectedId: null });
  state.catalog.agents = [];
  expect(staticUi(<BotList state={state} />)).toMatchSnapshot();
  renderUi(<BotList state={state} />);
  const main = screen.getByRole('region', { name: 'Main Bots' });
  expect(main.classList.contains('mb-3.5')).toBe(false);
  expect(main.querySelector('#bot-group-main')?.classList.contains('min-h-12')).toBe(false);
  expect(main.textContent).toBe('');
});
