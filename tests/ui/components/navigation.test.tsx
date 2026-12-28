// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

import { api } from '../../../src/ui/api.ts';

import { Automations, SessionSidebar } from '../../../src/ui/components/navigation.tsx';
import { agent, automation, workspace } from '../../support/ui/fixtures.ts';
import { staticUi } from '../../support/ui/render.tsx';

it('renders enabled and paused automations belonging to the selected bot', () => {
  const state = workspace({ id: 'daily-brief' });
  state.catalog.automations = [
    automation(),
    automation({
      id: 2,
      job_name: 'Weekend check',
      session_id: 'weekend',
      enabled: false,
      schedule: '0 10 * * 6',
    }),
    automation({ id: 3, agent_id: 2, job_name: 'Other bot job' }),
  ];
  expect(staticUi(<Automations state={state} />)).toMatchSnapshot();
});

it('renders the empty automation guidance', () => {
  const state = workspace();
  state.catalog.automations = [];
  expect(staticUi(<Automations state={state} />)).toMatchSnapshot();
});

it('renders archived automation navigation without edit controls', () => {
  expect(
    staticUi(<Automations state={workspace({ selected: agent({ archived_at: '2026-01-01' }) })} />),
  ).toMatchSnapshot();
});

it('renders the open session sidebar with catalog feedback', async () => {
  const state = workspace();
  state.catalog.error = 'Could not refresh bots.';
  state.drawer.open = true;
  expect(staticUi(<SessionSidebar state={state} />)).toMatchSnapshot();

  state.refresh = () => rerender(<SessionSidebar state={state} />);
  const { rerender } = render(<SessionSidebar state={state} />, { wrapper: MemoryRouter });
  vi.spyOn(api, 'createBotGroup').mockImplementation(async (name) => {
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

  expect(await screen.findByRole('button', { name: 'Weekend trips' })).toBeTruthy();
  expect(state.catalog.groups).toEqual([
    { id: 1, name: 'Research' },
    { id: 2, name: 'Weekend trips' },
  ]);
  expect(screen.queryByRole('textbox', { name: 'Category name' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Add category' })).toBeTruthy();
});
