// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { App } from '../../../src/ui/App.tsx';
import { api } from '../../../src/ui/api.ts';
import { Workspace } from '../../../src/ui/screens/workspace.tsx';
import { snapshot, view } from '../../support/ui/session.ts';
import { botSwitcher } from '../../support/ui/fixtures.ts';
import { stubDialogs } from '../../support/ui/globals.ts';
import { markup, renderUi } from '../../support/ui/render.tsx';
import { seedSession } from '../../support/ui/socket.ts';

it('renders the populated production workspace after catalog and conversation data load', async () => {
  vi.stubGlobal('innerWidth', 1024);
  vi.stubGlobal('innerHeight', 844);
  vi.stubGlobal(
    'visualViewport',
    Object.assign(new EventTarget(), { height: 420, scale: 1, offsetTop: 0 }),
  );
  seedSession();
  const { container } = renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');
  await screen.findByRole('heading', { name: 'Berlin weekend', level: 2 });
  await screen.findByRole('article', { name: 'Travel alerts' });
  await waitFor(() => {
    if (!container.querySelector('#select-agent-1[aria-current="page"]'))
      throw new Error('Bot selection is not ready');
  });
  expect(markup(container)).toMatchSnapshot();
});

it('switches chats by keyboard and sends a selected mention in the new chat', async () => {
  const { bots, target } = botSwitcher();
  vi.mocked(api.agents).mockResolvedValue({ agents: bots });
  vi.mocked(api.createSession).mockResolvedValue({ session: target });
  stubDialogs();
  seedSession({
    type: 'snapshot',
    ...snapshot({
      metadata: target,
      view: view({ commands: [{ name: 'skill:travel' }] }),
    }),
  });
  renderUi(<App />, '/missing');
  const user = userEvent.setup();
  await user.keyboard('{Meta>}k{/Meta}');
  const dialog = screen.getByRole('dialog', { name: 'Switch bot' });
  const search = within(dialog).getByRole('combobox', { name: 'Find a bot' });
  await within(dialog).findByRole('option', { name: 'Matato' });
  await user.type(search, 'not a bot');
  await within(dialog).findByText('No bots match.');
  expect(markup(dialog)).toMatchSnapshot('bot switcher with no matches');

  await user.clear(search);
  await user.type(search, 'mati');
  await user.keyboard('{ArrowDown}');
  expect(markup(dialog)).toMatchSnapshot('filtered bot switcher with a keyboard selection');
  await user.keyboard('{Enter}');
  await screen.findByRole('heading', { name: 'Matis Support', level: 1 });

  const message = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
  await user.type(message, 'Ask @mat');
  const mentions = screen.getByRole('listbox', { name: 'Bot mentions' });
  await user.keyboard('{ArrowDown}');
  expect(markup(mentions)).toMatchSnapshot('inline bot mention picker with a keyboard selection');
});

it('renders first-bot guidance after an empty catalog loads', async () => {
  vi.mocked(api.agents).mockResolvedValue({ agents: [] });
  const { container } = renderUi(<Workspace />);
  await screen.findByRole('heading', { name: 'Create your first bot' });
  expect(markup(container)).toMatchSnapshot();
});

it('renders catalog failure and retry without an active conversation', async () => {
  vi.mocked(api.agents).mockRejectedValue(new Error('Could not load workspace bots.'));
  const { container } = renderUi(<Workspace />);
  await screen.findByRole('button', { name: 'Retry loading bots' });
  expect(markup(container)).toMatchSnapshot();
});
