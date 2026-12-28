import { act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { mocked } from 'jest-mock';
import { Link } from 'react-router-dom';
import type { BrowserState } from '../../../src/shared/browser.ts';
import { api } from '../../../src/ui/api.ts';
import { browserApi } from '../../../src/ui/browserApi.ts';
import { Workspace } from '../../../src/ui/screens/workspace.tsx';
import { snapshot, view } from '../../support/ui/session.ts';
import { App } from '../../../src/ui/App.tsx';
import { agent, botSwitcher } from '../../support/ui/fixtures.ts';
import { stubDialogs, stubGlobal } from '../../support/ui/globals.ts';
import { mocks, tick, useClock } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';
import { seedSession } from '../../support/ui/socket.ts';
import { browserFrame, browserState, controlBrowser, loadBrowserImage } from '../browserFixture.ts';

export async function switchAndCloseBotTabs() {
  stubGlobal('desktop', { workspaces: { state: async () => null } });
  mocks
    .spyOn(browserApi, 'state')
    .mockResolvedValueOnce(
      browserState({ status: 'not-started', browserId: null, generation: null, tabs: [] }),
    )
    .mockResolvedValue(browserState());
  const close = mocks.spyOn(browserApi, 'closeTab').mockResolvedValue(undefined);
  mocks.spyOn(browserApi, 'admission').mockResolvedValue({
    token: 'viewer',
    expiresAt: Date.now() + 30000,
  });
  seedSession();
  const sockets = controlBrowser();
  renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');

  const user = userEvent.setup({ document });
  const settings = await within(document.body).findByRole('button', {
    name: 'Bot details and automations',
  });
  const toggle = within(document.body).getByRole('button', { name: 'Open browser' });
  expect(settings.nextElementSibling).toBe(toggle);
  await user.click(toggle);
  expect(within(document.body).queryByRole('button', { name: 'Open browser' })).toBeNull();
  expect(document.activeElement).toBe(
    within(document.body).getByRole('button', { name: 'Hide browser' }),
  );
  await waitFor(() => expect(sockets[0]?.sent).toContainEqual({ type: 'admit', token: 'viewer' }));
  act(() => sockets[0]?.state());

  const tabs = within(document.body).getByRole('tablist', { name: 'Shared browser tabs' });
  const first = within(tabs).getByRole('tab', { name: 'Disposable fixture', selected: true });
  expect(within(document.body).queryByRole('textbox', { name: 'New tab address' })).toBeNull();
  expect(within(document.body).queryByRole('button', { name: 'Open new tab' })).toBeNull();
  await user.click(first);
  await user.keyboard('{ArrowRight}');
  expect(sockets[0]?.sent).toContainEqual({ type: 'select', targetId: 'tab-two' });
  const second = within(tabs).getByRole('tab', { name: 'Popup fixture', selected: true });
  expect(document.activeElement).toBe(second);

  await user.click(within(tabs).getByRole('button', { name: 'Close tab: Disposable fixture' }));
  expect(close).toHaveBeenCalledWith('trip', {
    generation: 'generation-one',
    browserId: 'browser-one',
    targetId: 'tab-one',
  });
  act(() => sockets[0]?.state(browserState({ tabs: [browserState().tabs[1]!] }), 'tab-two'));
  expect(within(tabs).queryByRole('tab', { name: 'Disposable fixture' })).toBeNull();
  expect(within(tabs).getByRole('tab', { selected: true })).toBe(second);
  await user.click(within(document.body).getByRole('button', { name: 'Hide browser' }));
}

export async function checkSwitchAndCloseBotTabs() {
  expect(document.activeElement).toBe(
    within(document.body).getByRole('button', { name: 'Open browser' }),
  );
}

export async function theMobileKeyboardReducesTheViewport() {
  stubGlobal('innerWidth', 390);
  stubGlobal('innerHeight', 844);
  const viewport = Object.assign(new EventTarget(), { height: 844, scale: 1, offsetTop: 0 });
  stubGlobal('visualViewport', viewport);
  mocked(api.agents).mockResolvedValue({
    agents: [agent(), agent({ id: 2, name: 'Research' })],
  });
  seedSession();
  const { container } = renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');
  const workspace = container.firstElementChild as HTMLDivElement;
  const message = await within(document.body).findByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  const user = userEvent.setup({ document });
  await user.click(message);

  viewport.height = 420;
  viewport.dispatchEvent(new Event('resize'));
  expect(workspace.style.getPropertyValue('--workspace-height')).toBe('420px');

  viewport.offsetTop = 40;
  viewport.dispatchEvent(new Event('scroll'));
  await user.type(message, 'Ask @res');

  expect(workspace.style.position).toBe('fixed');
  expect(workspace.style.inset).toBe('40px 0px auto');
  expect(workspace.style.height).toBe('var(--workspace-height)');
  const mentions = within(document.body).getByRole('listbox', { name: 'Bot mentions' });
  await user.click(within(mentions).getByRole('option', { name: 'Research' }));
  expect(message.value).toBe('Ask @Research ');
  expect(document.activeElement).toBe(message);
  expect(within(document.body).queryByRole('listbox', { name: 'Bot mentions' })).toBeNull();
  await user.keyboard('@res');
  expect(within(document.body).getByRole('option', { name: 'Research' })).toBeTruthy();

  stubGlobal('innerWidth', 900);
  fireEvent(window, new Event('resize'));
  expect(workspace.style.position).toBe('');
  expect(workspace.style.getPropertyValue('--workspace-height')).toBe('');
  viewport.dispatchEvent(new Event('resize'));
  viewport.dispatchEvent(new Event('scroll'));
  expect(workspace.style.position).toBe('');

  stubGlobal('innerWidth', 390);
  fireEvent(window, new Event('resize'));
  expect(workspace.style.inset).toBe('40px 0px auto');

  await user.click(
    within(document.body).getByRole('heading', { name: 'Berlin weekend', level: 2 }),
  );
  viewport.height = 844;
  viewport.offsetTop = 0;
  viewport.dispatchEvent(new Event('resize'));
  expect(workspace.style.position).toBe('');
  expect(workspace.style.inset).toBe('');
  expect(workspace.style.height).toBe('');
  expect(workspace.style.getPropertyValue('--workspace-height')).toBe('');
  expect(message.value).toBe('Ask @Research @res');
  expect(within(document.body).getByRole('option', { name: 'Research' })).toBeTruthy();

  viewport.height = 420;
  viewport.dispatchEvent(new Event('resize'));
  expect(workspace.style.position).toBe('fixed');

  viewport.scale = 2;
  viewport.dispatchEvent(new Event('resize'));
  return { workspace };
}

export async function checkTheMobileKeyboardReducesTheViewport({
  workspace,
}: Awaited<ReturnType<typeof theMobileKeyboardReducesTheViewport>>) {
  expect(workspace.style.position).toBe('');
  expect(workspace.style.getPropertyValue('--workspace-height')).toBe('');
}

export async function enterAMentionWithoutVisualViewport() {
  stubGlobal('innerWidth', 390);
  stubGlobal('visualViewport', undefined);
  mocked(api.agents).mockResolvedValue({
    agents: [agent(), agent({ id: 2, name: 'Research' })],
  });
  seedSession();
  const { container } = renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');
  const message = await within(document.body).findByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  const user = userEvent.setup({ document });

  await user.type(message, '@res');
  await user.click(await within(document.body).findByRole('option', { name: 'Research' }));
  return { message, container };
}

export async function checkEnterAMentionWithoutVisualViewport({
  message,
  container,
}: Awaited<ReturnType<typeof enterAMentionWithoutVisualViewport>>) {
  expect(message.value).toBe('@Research ');
  expect((container.firstElementChild as HTMLDivElement).style.position).toBe('');
}

export async function openTheCurrentBrowserFromADraft() {
  useClock({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  let discover: (state: BrowserState) => void = () => {};
  const metadata = new Promise<BrowserState>((resolve) => {
    discover = resolve;
  });
  const read = mocks
    .spyOn(browserApi, 'state')
    .mockImplementation((id) =>
      id === 'trip' ? metadata : Promise.resolve(browserState({ sessionId: id })),
    );
  mocks.spyOn(browserApi, 'admission').mockResolvedValue({
    token: 'viewer-admission',
    expiresAt: Date.now() + 30000,
  });
  seedSession();
  controlBrowser();
  const user = userEvent.setup({ document });
  renderUi(
    <>
      <Link to="/sessions/other">Other conversation</Link>
      <Link to="/sessions/trip">Original conversation</Link>
      <Workspace />
    </>,
    '/sessions/trip',
    '/sessions/:id',
  );
  const draft = await within(document.body).findByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(draft, 'Keep my draft');
  const transcript = within(document.body).getByRole('region', { name: 'Conversation transcript' });
  transcript.scrollTop = 87;

  await act(async () => {
    discover(browserState({ status: 'starting' }));
  });
  expect(within(document.body).getByRole('button', { name: 'Hide browser' })).toBeTruthy();
  expect(document.activeElement).toBe(draft);
  expect(within(document.body).getByRole('textbox', { name: 'Message' })).toBe(draft);
  expect(draft.value).toBe('Keep my draft');
  expect(within(document.body).getByRole('region', { name: 'Conversation transcript' })).toBe(
    transcript,
  );
  expect(transcript.scrollTop).toBe(87);
  expect(read.mock.calls.every(([id]) => id === 'trip')).toBe(true);

  await user.click(within(document.body).getByRole('button', { name: 'Hide browser' }));
  act(() => tick(6000));
  expect(
    within(document.body)
      .getByRole('button', { name: 'Open browser' })
      .getAttribute('aria-expanded'),
  ).toBe('false');
  await user.click(within(document.body).getByRole('link', { name: 'Other conversation' }));
  await waitFor(() =>
    expect(within(document.body).getByRole('button', { name: 'Hide browser' })).toBeTruthy(),
  );
  expect(read.mock.calls.some(([id]) => id === 'other')).toBe(true);
  await user.click(within(document.body).getByRole('button', { name: 'Hide browser' }));
  await user.click(within(document.body).getByRole('link', { name: 'Original conversation' }));
  act(() => tick(6000));
}

export async function checkOpenTheCurrentBrowserFromADraft() {
  expect(
    within(document.body)
      .getByRole('button', { name: 'Open browser' })
      .getAttribute('aria-expanded'),
  ).toBe('false');
  expect(
    within(document.body).getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value,
  ).toBe('Keep my draft');
}

export async function followAnOrdinaryChatLink() {
  mocks
    .spyOn(browserApi, 'state')
    .mockResolvedValue(
      browserState({ status: 'not-started', browserId: null, generation: null, tabs: [] }),
    );
  const openLink = mocks.spyOn(browserApi, 'openLink');
  seedSession({
    type: 'snapshot',
    ...snapshot({
      view: view({
        messages: [
          {
            role: 'assistant',
            content: [{ type: 'text', text: '[Read the guide](https://fixture.example/popup)' }],
          },
        ],
      }),
    }),
  });
  renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');
  const link = await within(document.body).findByRole('link', { name: 'Read the guide' });
  expect(link.getAttribute('href')).toBe('https://fixture.example/popup');
  expect(link.getAttribute('target')).toBe('_blank');
  await userEvent.setup({ document }).click(link);
  return { openLink };
}

export async function checkFollowAnOrdinaryChatLink({
  openLink,
}: Awaited<ReturnType<typeof followAnOrdinaryChatLink>>) {
  expect(openLink).not.toHaveBeenCalled();
  expect(within(document.body).queryByRole('button', { name: 'Hide browser' })).toBeNull();
}

export async function theWorkspaceDiscoversABackgroundBrowser() {
  useClock({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  const status = mocks.spyOn(browserApi, 'status').mockResolvedValue({ sessions: [] });
  mocks
    .spyOn(browserApi, 'state')
    .mockResolvedValue(
      browserState({ status: 'not-started', browserId: null, generation: null, tabs: [] }),
    );
  const admission = mocks.spyOn(browserApi, 'admission');
  seedSession();
  const user = userEvent.setup({ document });
  renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');
  const draft = await within(document.body).findByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(draft, 'Keep my current draft');

  status.mockResolvedValue({ sessions: ['other'] });
  await act(async () => tick(2000));
  expect(within(document.body).getByText('1 background browser active').getAttribute('role')).toBe(
    'status',
  );
  expect(
    within(document.body).getByRole('heading', { name: 'Berlin weekend', level: 2 }),
  ).toBeTruthy();
  expect(within(document.body).getByRole('textbox', { name: 'Message' })).toBe(draft);
  expect(draft.value).toBe('Keep my current draft');
  expect(document.activeElement).toBe(draft);
  expect(
    within(document.body)
      .getByRole('button', { name: 'Open browser' })
      .getAttribute('aria-expanded'),
  ).toBe('false');
  expect(admission).not.toHaveBeenCalled();

  status.mockResolvedValue({ sessions: ['trip'] });
  await act(async () => tick(2000));
}

export async function checkTheWorkspaceDiscoversABackgroundBrowser() {
  expect(within(document.body).queryByText('1 background browser active')).toBeNull();
}

export async function resizeBrowserAndDetailsAndPressEscape() {
  stubGlobal('innerWidth', 1600);
  mocks
    .spyOn(browserApi, 'state')
    .mockResolvedValue(
      browserState({ status: 'not-started', browserId: null, generation: null, tabs: [] }),
    );
  seedSession();
  const user = userEvent.setup({ document });
  const { container } = renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');
  await within(document.body).findByRole('textbox', { name: 'Message' });
  const details = within(document.body).getByRole('separator', { name: 'Resize bot details' });
  fireEvent.keyDown(details, { key: 'End' });
  expect(details.getAttribute('aria-valuenow')).toBe('560');

  await user.click(within(document.body).getByRole('button', { name: 'Open browser' }));
  const browser = within(document.body).getByRole('separator', { name: 'Resize browser' });
  expect(Number(browser.getAttribute('aria-valuenow'))).toBeCloseTo(597.6);
  fireEvent.keyDown(browser, { key: 'End' });
  expect(browser.getAttribute('aria-valuenow')).toBe('1128');
  const hide = within(document.body).getByRole('button', { name: 'Hide browser' });
  hide.focus();
  expect(container.querySelector('#utility-panel')?.getAttribute('data-expanded')).toBe('false');
  expect(container.querySelector('main')?.getAttribute('aria-hidden')).toBe('false');
  await user.keyboard('{Escape}');
  return { container };
}

export async function checkResizeBrowserAndDetailsAndPressEscape({
  container,
}: Awaited<ReturnType<typeof resizeBrowserAndDetailsAndPressEscape>>) {
  expect(document.activeElement).toBe(
    within(document.body).getByRole('button', { name: 'Open browser' }),
  );
  expect(container.querySelector('#utility-panel')?.getAttribute('data-open')).toBe('false');
}

export async function expandBrowserAtAWidthOfVariantPixels(variant: string) {
  const variants = {
    '899': 899,
    '900': 900,
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const width = variants[variant as keyof typeof variants];

  stubGlobal('innerWidth', width);
  mocks
    .spyOn(browserApi, 'state')
    .mockResolvedValue(
      browserState({ status: 'not-started', browserId: null, generation: null, tabs: [] }),
    );
  seedSession();
  const user = userEvent.setup({ document });
  const { container } = renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');
  const draft = await within(document.body).findByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await user.type(draft, 'Mobile draft');
  await user.click(within(document.body).getByRole('button', { name: 'Open browser' }));
  expect(container.querySelector('#utility-panel')?.getAttribute('data-expanded')).toBe('true');
  expect(within(document.body).getByRole('button', { name: 'Hide browser' })).toBeTruthy();
  await user.click(within(document.body).getByRole('button', { name: 'Hide browser' }));
  expect(document.activeElement).toBe(
    within(document.body).getByRole('button', { name: 'Open browser' }),
  );
  expect(
    within(document.body).getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value,
  ).toBe('Mobile draft');
  await user.click(
    within(document.body).getByRole('button', { name: 'Bot details and automations' }),
  );
  return { container };
}

export async function checkExpandBrowserAtAWidthOfVariantPixels({
  container,
}: Awaited<ReturnType<typeof expandBrowserAtAWidthOfVariantPixels>>) {
  expect(container.querySelector('#utility-panel')?.getAttribute('data-browser')).toBe('false');
  expect(container.querySelector('#utility-panel')?.getAttribute('data-expanded')).toBe('false');
}

export async function pressEscapeInsideTheSharedPageAndThenThePanel() {
  mocks.spyOn(browserApi, 'state').mockResolvedValue(browserState());
  mocks.spyOn(browserApi, 'admission').mockResolvedValue({
    token: 'workspace-admission',
    expiresAt: Date.now() + 30000,
  });
  seedSession();
  const sockets = controlBrowser();
  const { container } = renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');
  await waitFor(() => expect(sockets).toHaveLength(1));
  const socket = sockets[0]!;
  act(() => {
    socket.state();
    socket.frame();
  });
  const image = within(document.body).getByRole<HTMLImageElement>('img', {
    name: 'Bot browser viewport',
  });
  act(() => loadBrowserImage(image));
  mocks.spyOn(image, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 30, 640, 360));
  image.focus();
  fireEvent.keyDown(image, { key: 'Escape' });
  expect(socket.sent.at(-1)).toMatchObject({
    type: 'input',
    input: { kind: 'key', key: 'Escape' },
  });
  expect(container.querySelector('#utility-panel')?.getAttribute('data-open')).toBe('true');
  fireEvent.keyUp(image, { key: 'Escape' });
  act(() => socket.frame(browserFrame({ sequence: 2, jpeg: 'cGVuZGluZw==' })));
  fireEvent.keyDown(image, { key: 'Escape' });
  expect(container.querySelector('#utility-panel')?.getAttribute('data-open')).toBe('true');

  const hide = within(document.body).getByRole('button', { name: 'Hide browser' });
  hide.focus();
  fireEvent.keyDown(hide, { key: 'Escape' });
  return { container, socket };
}

export async function checkPressEscapeInsideTheSharedPageAndThenThePanel({
  container,
  socket,
}: Awaited<ReturnType<typeof pressEscapeInsideTheSharedPageAndThenThePanel>>) {
  expect(container.querySelector('#utility-panel')?.getAttribute('data-open')).toBe('false');
  expect(document.activeElement).toBe(
    within(document.body).getByRole('button', { name: 'Open browser' }),
  );
  expect(socket.sent.at(-1)).toEqual({ type: 'visible', visible: false });
}

export async function toggleDetails() {
  const screen = within(document.body);
  stubGlobal('innerWidth', 1024);
  stubGlobal('innerHeight', 844);
  stubGlobal(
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
  expect((container.firstElementChild as HTMLDivElement).style.position).toBe('');

  const user = userEvent.setup({ document });
  const details = screen.getByRole('button', { name: 'Bot details and automations' });
  expect(details.getAttribute('aria-expanded')).toBe('true');
  await user.click(details);
  expect(details.getAttribute('aria-expanded')).toBe('false');
  expect(screen.getByRole('complementary', { name: 'Bot details' }).getAttribute('data-open')).toBe(
    'false',
  );
  await user.click(details);

  return { screen, details };
}

export async function checkToggleDetails({
  screen,
  details,
}: Awaited<ReturnType<typeof toggleDetails>>) {
  expect(details.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('complementary', { name: 'Bot details' }).getAttribute('data-open')).toBe(
    'true',
  );
}

export async function sendMention() {
  const screen = within(document.body);
  const { bots, target } = botSwitcher();
  mocked(api.agents).mockResolvedValue({ agents: bots });
  mocked(api.createSession).mockResolvedValue({ session: target });
  stubDialogs();
  seedSession({
    type: 'snapshot',
    ...snapshot({
      metadata: target,
      view: view({ commands: [{ name: 'skill:travel' }] }),
    }),
  });
  const request = mocks.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
  stubGlobal('fetch', request);
  renderUi(<App />, '/missing');
  const user = userEvent.setup({ document });
  const back = screen.getByRole('link', { name: 'Return to conversations' });
  back.focus();

  await user.keyboard('{Meta>}k{/Meta}');
  let dialog = screen.getByRole('dialog', { name: 'Switch bot' });
  let search = within(dialog).getByRole('combobox', { name: 'Find a bot' });
  expect(document.activeElement).toBe(search);
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(document.activeElement).toBe(back);

  await user.keyboard('{Meta>}k{/Meta}');
  dialog = screen.getByRole('dialog', { name: 'Switch bot' });
  search = within(dialog).getByRole('combobox', { name: 'Find a bot' });
  await within(dialog).findByRole('option', { name: 'Matato' });
  await user.type(search, 'not a bot');
  await within(dialog).findByText('No bots match.');

  await user.clear(search);
  await user.type(search, 'mati');
  expect(within(dialog).queryByRole('option', { name: 'Matato' })).toBeNull();
  await user.keyboard('{ArrowDown}');
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: 'Matis Support', level: 1 })).toBeTruthy();
  expect(screen.queryByRole('dialog', { name: 'Switch bot' })).toBeNull();

  const message = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
  await user.type(message, 'Email contact@example.com');
  expect(screen.queryByRole('listbox', { name: 'Bot mentions' })).toBeNull();
  await user.clear(message);
  await user.type(message, '/travel');
  expect(screen.getByRole('option', { name: /skill:travel/ })).toBeTruthy();
  await user.keyboard('{Escape}');
  await user.clear(message);
  await user.type(message, 'Ask @mat');
  const mentions = screen.getByRole('listbox', { name: 'Bot mentions' });
  expect(
    within(mentions)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['Matato', 'Matis Research']);
  await user.keyboard('{ArrowDown}');
  await user.keyboard('{Enter}');
  expect(message.value).toBe('Ask @"Matis Research" ');
  const command = '/api/ui/sessions/matis-support/command';
  expect(request).not.toHaveBeenCalledWith(command, expect.anything());
  await user.type(message, 'for opening hours.{Enter}');

  return { request, command };
}

export async function checkSendMention({
  request,
  command,
}: Awaited<ReturnType<typeof sendMention>>) {
  await waitFor(() => {
    expect(request).toHaveBeenCalledWith(
      command,
      expect.objectContaining({
        body: JSON.stringify({
          type: 'prompt',
          message: 'Ask @"Matis Research" for opening hours.',
        }),
      }),
    );
  });
}
