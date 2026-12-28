import { act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { mocked } from 'jest-mock';
import { browserApi } from '../../../src/ui/browserApi.ts';
import { BrowserPanel } from '../../../src/ui/components/browserPanel.tsx';
import { stubGlobal } from '../../support/ui/globals.ts';
import { mocks, restoreClock, tick, useClock } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';
import { browserFrame, browserState, controlBrowser, loadBrowserImage } from '../browserFixture.ts';

function seedBrowser() {
  mocks.spyOn(browserApi, 'state').mockResolvedValue(browserState());
  mocks.spyOn(browserApi, 'admission').mockResolvedValue({
    token: 'one-use-admission',
    expiresAt: Date.now() + 30000,
  });
  return controlBrowser();
}

function panel(sessionId = 'trip') {
  return <BrowserPanel sessionId={sessionId} renderHeader={(controls) => controls} />;
}

function loadedImage() {
  const image = within(document.body).getByRole<HTMLImageElement>('img', {
    name: 'Bot browser viewport',
  });
  act(() => loadBrowserImage(image));
  mocks.spyOn(image, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 30, 640, 360));
  image.setPointerCapture = () => {};
  image.releasePointerCapture = () => {};
  return image;
}

export async function openAnInactiveBrowserPanelAndThenARunningOne() {
  let state = browserState({ browserId: null, generation: null, tabs: [], status: 'not-started' });
  const fetcher = mocks.fn(async (path: string, options?: RequestInit) => {
    expect(options?.credentials).toBe('same-origin');
    if (path.endsWith('/admission')) {
      expect(options?.method).toBe('POST');
      expect(options?.body).toBe('{}');
      return new Response(
        JSON.stringify({ token: 'private-admission', expiresAt: Date.now() + 30000 }),
      );
    }
    expect(path).toBe('/api/ui/sessions/trip/browser');
    expect(options?.method).toBe('GET');
    return new Response(JSON.stringify(state));
  });
  stubGlobal('fetch', fetcher);
  const sockets = controlBrowser();
  const first = renderUi(panel());
  await within(document.body).findByText('Ask this bot to browse a website.');
  expect(sockets).toHaveLength(0);
  expect(fetcher.mock.calls.map(([path]) => path)).toEqual(['/api/ui/sessions/trip/browser']);
  first.unmount();

  state = browserState();
  renderUi(panel());
  return { sockets };
}

export async function checkOpenAnInactiveBrowserPanelAndThenARunningOne({
  sockets,
}: Awaited<ReturnType<typeof openAnInactiveBrowserPanelAndThenARunningOne>>) {
  await waitFor(() => expect(sockets).toHaveLength(1));
  expect(sockets[0]!.url).toBe('ws://localhost:3000/api/ui/sessions/trip/browser/view');
  expect(sockets[0]!.sent).toEqual([{ type: 'admit', token: 'private-admission' }]);
  expect(localStorage.length).toBe(0);
}

export async function interactWithTheEmbeddedBrowserPage() {
  const sockets = seedBrowser();
  renderUi(panel());
  await waitFor(() => expect(sockets).toHaveLength(1));
  const socket = sockets[0]!;
  act(() => {
    socket.state();
    // The private-web client can have a different clock from the backend.
    socket.frame(browserFrame({ capturedAt: Date.now() - 60000 }));
  });
  const viewport = within(document.body).getByRole('img', { name: 'Bot browser viewport' });
  fireEvent.pointerDown(viewport, { button: 0, clientX: 340, clientY: 210 });
  expect(socket.sent.filter((message) => message.type === 'input')).toEqual([]);

  const image = loadedImage();
  expect(socket.sent.at(-1)).toMatchObject({ type: 'displayed', sequence: 1, targetId: 'tab-one' });
  mocked(image.getBoundingClientRect).mockReturnValue(new DOMRect(20, 30, 360, 900));
  fireEvent.pointerDown(image, { button: 0, clientX: 200, clientY: 480 });
  fireEvent.pointerUp(image, { button: 0, clientX: 200, clientY: 480 });
  expect(within(document.body).queryByLabelText('Text for the selected page field')).toBeNull();

  expect(socket.sent.filter((message) => message.type === 'input')).toMatchObject([
    {
      type: 'input',
      generation: 'generation-one',
      browserId: 'browser-one',
      targetId: 'tab-one',
      sequence: 1,
      scale: 0.5,
      offsetX: 20,
      offsetY: 30,
      input: { kind: 'pointer', action: 'down', x: 360, y: 640 },
    },
    { input: { kind: 'pointer', action: 'up', x: 360, y: 640 } },
  ]);
  fireEvent.keyDown(image, { key: 'a' });
  fireEvent.keyUp(image, { key: 'a' });
  return { socket };
}

export async function checkInteractWithTheEmbeddedBrowserPage({
  socket,
}: Awaited<ReturnType<typeof interactWithTheEmbeddedBrowserPage>>) {
  expect(socket.sent.slice(-2)).toMatchObject([
    { input: { kind: 'key', action: 'down', key: 'a' } },
    { input: { kind: 'key', action: 'up', key: 'a' } },
  ]);
}

export async function theBrowserViewerReconnectsAfterInput() {
  const sockets = seedBrowser();
  const first = renderUi(panel());
  await waitFor(() => expect(sockets).toHaveLength(1));
  const old = sockets[0]!;
  act(() => {
    old.state();
    old.frame();
  });
  fireEvent.keyDown(loadedImage(), { key: 'Enter' });
  expect(old.sent.at(-1)).toMatchObject({ type: 'input', input: { kind: 'key', key: 'Enter' } });
  act(() => old.close());
  expect(within(document.body).getByText(/Reconnecting viewer/)).toBeTruthy();
  expect(within(document.body).getByText(/Stale image/)).toBeTruthy();
  await waitFor(() => expect(sockets).toHaveLength(2));
  const next = sockets[1]!;
  act(() => {
    next.state();
  });
  expect(within(document.body).getByText(/Stale image/)).toBeTruthy();
  act(() => {
    next.frame();
  });
  const image = loadedImage();
  act(() => old.frame(browserFrame({ jpeg: 'b2xkLWZyYW1l', sequence: 90 })));
  expect(image.src).not.toContain('b2xkLWZyYW1l');
  expect(next.sent.map((message) => message.type)).toEqual(['admit', 'displayed']);
  first.unmount();
  expect(next.sent.at(-1)).toEqual({ type: 'visible', visible: false });
  expect(next.readyState).toBe(3);

  renderUi(panel());
  await waitFor(() => expect(sockets).toHaveLength(3));
  const reopened = sockets[2]!;
  act(() => {
    reopened.state();
    reopened.frame();
  });
  const reopenedImage = loadedImage();
  expect(reopened.sent.map((message) => message.type)).toEqual(['admit', 'displayed']);
  fireEvent.keyDown(reopenedImage, { key: 'Enter' });
  return { reopened };
}

export async function checkTheBrowserViewerReconnectsAfterInput({
  reopened,
}: Awaited<ReturnType<typeof theBrowserViewerReconnectsAfterInput>>) {
  expect(reopened.sent.at(-1)).toMatchObject({
    type: 'input',
    input: { kind: 'key', key: 'Enter' },
  });
}

export async function aBackgroundTabStartsLoading() {
  const sockets = seedBrowser();
  const user = userEvent.setup({ document });
  renderUi(panel());
  await waitFor(() => expect(sockets).toHaveLength(1));
  const socket = sockets[0]!;
  const state = browserState();
  const pending = {
    ...state,
    tabs: state.tabs.map((tab) => (tab.targetId === 'tab-two' ? { ...tab, loading: true } : tab)),
  };

  act(() => socket.state(pending));
  expect(within(document.body).queryByText('Loading page…')).toBeNull();
  await user.click(within(document.body).getByRole('tab', { name: 'Popup fixture' }));
  act(() => socket.state(pending, 'tab-two'));
  expect(within(document.body).getByText('Loading page…').getAttribute('role')).toBe('status');

  act(() => socket.state(state, 'tab-two'));
}

export async function checkABackgroundTabStartsLoading() {
  expect(within(document.body).queryByText('Loading page…')).toBeNull();
}

export async function theBrowserSelectionOrGenerationChanges() {
  const sockets = seedBrowser();
  const user = userEvent.setup({ document });
  const rendered = renderUi(panel());
  await waitFor(() => expect(sockets).toHaveLength(1));
  const socket = sockets[0]!;
  act(() => {
    socket.state();
    socket.frame();
  });
  const oldImage = loadedImage();
  await user.click(within(document.body).getByRole('tab', { name: 'Popup fixture' }));
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
  expect(socket.sent.at(-1)).toEqual({ type: 'select', targetId: 'tab-two' });
  act(() => {
    socket.frame(browserFrame({ sequence: 2 }));
    loadBrowserImage(oldImage);
  });
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
  act(() => {
    socket.state(browserState(), 'tab-two');
    socket.frame(browserFrame({ sequence: 3, targetId: 'tab-two' }));
  });
  loadedImage();

  const changed = browserState({ generation: 'generation-two', browserId: 'browser-two' });
  act(() => socket.state(changed));
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
  act(() => socket.frame(browserFrame({ sequence: 4 })));
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
  act(() =>
    socket.frame(
      browserFrame({
        generation: 'generation-two',
        browserId: 'browser-two',
        sequence: 1,
        jpeg: 'bmV3LWZyYW1l',
      }),
    ),
  );
  expect(
    within(document.body).getByRole<HTMLImageElement>('img', { name: 'Bot browser viewport' }).src,
  ).toContain('bmV3LWZyYW1l');
  act(() =>
    socket.state(browserState({ generation: 'generation-two', browserId: 'browser-three' })),
  );
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
  act(() =>
    socket.frame(
      browserFrame({ generation: 'generation-two', browserId: 'browser-two', sequence: 2 }),
    ),
  );
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
  act(() =>
    socket.frame(
      browserFrame({ generation: 'generation-two', browserId: 'browser-three', sequence: 1 }),
    ),
  );
  expect(within(document.body).getByRole('img', { name: 'Bot browser viewport' })).toBeTruthy();

  rendered.rerender(panel('other-session'));
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
  act(() => socket.frame(browserFrame({ sequence: 5 })));
}

export async function checkTheBrowserSelectionOrGenerationChanges() {
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
}

export async function aSelectedPopupDisappears() {
  const sockets = seedBrowser();
  const user = userEvent.setup({ document });
  renderUi(panel());
  await waitFor(() => expect(sockets).toHaveLength(1));
  const socket = sockets[0]!;
  act(() => {
    socket.state();
    socket.frame();
  });
  loadedImage();
  await user.click(within(document.body).getByRole('tab', { name: 'Popup fixture' }));

  act(() => {
    socket.state(browserState({ tabs: [browserState().tabs[0]!] }));
    socket.frame(browserFrame({ sequence: 2, targetId: 'tab-two' }));
  });
  expect(within(document.body).getByRole('tab', { selected: true }).textContent).toBe(
    'Disposable fixture',
  );
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
  act(() => socket.frame(browserFrame({ sequence: 3 })));
  loadedImage();
  return { socket };
}

export async function checkASelectedPopupDisappears({
  socket,
}: Awaited<ReturnType<typeof aSelectedPopupDisappears>>) {
  expect(socket.sent.at(-1)).toMatchObject({ type: 'displayed', sequence: 3, targetId: 'tab-one' });
}

export async function theDocumentIsHiddenBetweenIdenticalStillFrames() {
  const sockets = seedBrowser();
  renderUi(panel());
  await waitFor(() => expect(sockets).toHaveLength(1));
  const socket = sockets[0]!;
  act(() => {
    socket.state();
    socket.frame();
  });
  const image = loadedImage();
  act(() => socket.frame(browserFrame({ sequence: 2 })));
  expect(socket.sent.at(-1)).toMatchObject({ type: 'displayed', sequence: 2 });
  act(() => socket.frame(browserFrame({ sequence: 3, jpeg: 'bmV3LWltYWdl' })));
  fireEvent.load(image);
  expect(socket.sent.at(-1)).toMatchObject({ type: 'displayed', sequence: 2 });
  loadedImage();
  expect(socket.sent.at(-1)).toMatchObject({ type: 'displayed', sequence: 3 });
  const hidden = mocks.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(socket.sent.at(-1)).toEqual({ type: 'visible', visible: false });
  expect(socket.readyState).toBe(3);
  expect(within(document.body).getByText(/capture paused/)).toBeTruthy();
  hidden.mockReturnValue(false);
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  return { sockets };
}

export async function checkTheDocumentIsHiddenBetweenIdenticalStillFrames({
  sockets,
}: Awaited<ReturnType<typeof theDocumentIsHiddenBetweenIdenticalStillFrames>>) {
  await waitFor(() => expect(sockets).toHaveLength(2));
  expect(sockets[1]!.sent).toEqual([{ type: 'admit', token: 'one-use-admission' }]);
}

export async function cancelAGestureAndReleasePhysicalKeys() {
  const sockets = seedBrowser();
  renderUi(panel());
  await waitFor(() => expect(sockets).toHaveLength(1));
  const socket = sockets[0]!;
  act(() => {
    socket.state();
    socket.frame();
  });
  const image = loadedImage();
  fireEvent.pointerDown(image, { pointerId: 1, button: 2, clientX: 340, clientY: 210 });
  fireEvent.pointerCancel(image, { pointerId: 1 });
  fireEvent.lostPointerCapture(image, { pointerId: 1 });
  fireEvent.pointerDown(image, { pointerId: 2, button: 0, clientX: 340, clientY: 210 });
  fireEvent.lostPointerCapture(image, { pointerId: 2 });
  fireEvent.pointerUp(image, { pointerId: 2, button: 0, clientX: 340, clientY: 210 });

  fireEvent.keyDown(image, { code: 'ShiftLeft', key: 'Shift' });
  fireEvent.keyDown(image, { code: 'ShiftRight', key: 'Shift' });
  fireEvent.keyUp(image, { code: 'ShiftLeft', key: 'Shift' });
  fireEvent.keyDown(image, { code: 'KeyA', key: 'A' });
  fireEvent.keyUp(image, { code: 'ShiftRight', key: 'Shift' });
  fireEvent.keyUp(image, { code: 'KeyA', key: 'a' });
  fireEvent.keyDown(image, { code: 'KeyB', key: 'B' });
  fireEvent.blur(image);
  fireEvent.keyUp(image, { code: 'KeyB', key: 'b' });
  return { socket };
}

export async function checkCancelAGestureAndReleasePhysicalKeys({
  socket,
}: Awaited<ReturnType<typeof cancelAGestureAndReleasePhysicalKeys>>) {
  expect(socket.sent.filter((message) => message.type === 'input')).toMatchObject([
    { input: { kind: 'pointer', action: 'down', button: 'right' } },
    { input: { kind: 'pointer', action: 'cancel', button: 'right' } },
    { input: { kind: 'pointer', action: 'down', button: 'left' } },
    { input: { kind: 'pointer', action: 'cancel', button: 'left' } },
    { input: { kind: 'key', action: 'down', key: 'Shift' } },
    { input: { kind: 'key', action: 'down', key: 'Shift' } },
    { input: { kind: 'key', action: 'down', key: 'A' } },
    { input: { kind: 'key', action: 'up', key: 'Shift' } },
    { input: { kind: 'key', action: 'up', key: 'A' } },
    { input: { kind: 'key', action: 'down', key: 'B' } },
    { input: { kind: 'key', action: 'up', key: 'B' } },
  ]);
}

export async function sendKeyboardClipboardScrollAndDialogInput() {
  const sockets = seedBrowser();
  const user = userEvent.setup({ document });
  renderUi(
    <>
      <button id="hide-browser-button" type="button">
        Hide browser
      </button>
      {panel()}
    </>,
  );
  await waitFor(() => expect(sockets).toHaveLength(1));
  const socket = sockets[0]!;
  const state = browserState();
  act(() => {
    socket.state(state);
    socket.frame();
  });
  const image = loadedImage();
  fireEvent.keyDown(image, { key: 'Enter' });
  fireEvent.keyUp(image, { key: 'Enter' });
  fireEvent.wheel(image, { clientX: 340, clientY: 210, deltaY: 120, deltaX: 0 });
  fireEvent.paste(image, { clipboardData: { getData: () => 'user-initiated-paste' } });
  expect(socket.sent.filter((message) => message.type === 'input')).toMatchObject([
    { input: { kind: 'key', action: 'down', key: 'Enter' } },
    { input: { kind: 'key', action: 'up', key: 'Enter' } },
    { input: { kind: 'scroll', x: 360, y: 640, deltaY: 120 } },
    { input: { kind: 'text', text: 'user-initiated-paste' } },
  ]);
  fireEvent.keyDown(image, { key: 'Process', isComposing: true });
  expect(
    within(document.body).getByText(/IME and composed keyboard input are not supported/),
  ).toBeTruthy();
  expect(socket.sent.filter((message) => message.type === 'input')).toHaveLength(4);
  image.focus();
  fireEvent.keyDown(image, { key: 'Shift', shiftKey: true });
  fireEvent.keyDown(image, { key: 'Escape', shiftKey: true });
  expect(document.activeElement?.id).toBe('hide-browser-button');
  expect(socket.sent.at(-1)).toMatchObject({ input: { kind: 'key', action: 'up', key: 'Shift' } });
  expect(socket.sent.filter((message) => message.type === 'input')).toHaveLength(6);
  state.tabs[0]!.dialog = {
    id: 1,
    type: 'prompt',
    message: 'Disposable fixture prompt',
    defaultValue: '',
  };
  act(() => socket.state(state));
  fireEvent.keyDown(image, { key: 'Enter' });
  fireEvent.wheel(image, { clientX: 340, clientY: 210, deltaY: 120, deltaX: 0 });
  expect(socket.sent.filter((message) => message.type === 'input')).toHaveLength(6);
  mocks.spyOn(performance, 'now').mockReturnValue(performance.now() + 4000);
  mocked(image.getBoundingClientRect).mockReturnValue(new DOMRect(20, -100, 640, 360));
  image.focus();
  fireEvent.keyDown(image, { key: 'Escape', shiftKey: true });
  expect(document.activeElement?.id).toBe('hide-browser-button');
  const response = within(document.body).getByLabelText<HTMLInputElement>('Dialog response');
  response.focus();
  fireEvent.keyDown(response, { key: 'Escape', shiftKey: true });
  expect(document.activeElement?.id).toBe('hide-browser-button');
  expect(socket.sent.filter((message) => message.type === 'input')).toHaveLength(6);
  fireEvent.change(response, { target: { value: 'disposable-answer' } });
  const beforeAnswer = socket.sent.length;
  await user.dblClick(within(document.body).getByRole('button', { name: 'Accept website dialog' }));
  expect(socket.sent.at(-1)).toMatchObject({
    type: 'input',
    input: { kind: 'dialog', dialogId: 1, accept: true, text: 'disposable-answer' },
    offsetY: -100,
  });
  expect(response.value).toBe('');
  await user.click(within(document.body).getByRole('button', { name: 'Dismiss website dialog' }));
  expect(socket.sent).toHaveLength(beforeAnswer + 1);

  state.tabs[0]!.dialog = { ...state.tabs[0]!.dialog!, id: 2 };
  act(() => socket.state(state));
  await user.click(within(document.body).getByRole('button', { name: 'Dismiss website dialog' }));
  expect(socket.sent.at(-1)).toMatchObject({
    type: 'input',
    input: { kind: 'dialog', dialogId: 2, accept: false },
  });
  act(() => socket.emit({ type: 'error', code: 'action_unavailable' }));
  return { socket };
}

export async function checkSendKeyboardClipboardScrollAndDialogInput({
  socket,
}: Awaited<ReturnType<typeof sendKeyboardClipboardScrollAndDialogInput>>) {
  expect(within(document.body).getByRole('alert').textContent).toContain('not retried');
  act(() => socket.state(browserState()));
}

export async function theBrowserLosesConfirmationOfAnAction() {
  const sockets = seedBrowser();
  const user = userEvent.setup({ document });
  const end = mocks
    .spyOn(browserApi, 'end')
    .mockRejectedValueOnce(new Error('Browser runtime changed; no runtime ended'))
    .mockResolvedValue(undefined);
  renderUi(panel());
  await waitFor(() => expect(sockets).toHaveLength(1));
  const socket = sockets[0]!;
  useClock();
  try {
    act(() => {
      socket.state(browserState({ status: 'uncertain' }));
      socket.frame();
    });
    const badge = within(document.body).getByRole('button', { name: 'Browser paused' });
    expect(badge.getAttribute('aria-expanded')).toBe('true');
    act(() => tick(8000));
    expect(badge.getAttribute('aria-expanded')).toBe('false');
  } finally {
    restoreClock();
  }
  const badge = within(document.body).getByRole('button', { name: 'Browser paused' });
  await user.click(badge);
  expect(badge.getAttribute('aria-expanded')).toBe('true');
  expect(within(document.body).getByText('Check the website before trying again.')).toBeTruthy();
  const image = loadedImage();
  fireEvent.keyDown(image, { key: 'Enter' });
  expect(image.tabIndex).toBe(-1);
  expect(socket.sent.some((message) => message.type === 'input')).toBe(false);
  act(() => socket.state(browserState({ status: 'unsupported' })));
  expect(
    within(document.body).getByText(/Linux browser sandbox and isolated network prerequisites/),
  ).toBeTruthy();
  expect(within(document.body).queryByRole('img', { name: 'Bot browser viewport' })).toBeNull();
  await user.click(within(document.body).getByRole('button', { name: 'End runtime' }));
  await user.click(within(document.body).getByRole('button', { name: 'Cancel end runtime' }));
  expect(end).not.toHaveBeenCalled();
  await user.click(within(document.body).getByRole('button', { name: 'End runtime' }));
  act(() =>
    socket.state(
      browserState({
        status: 'unsupported',
        generation: 'generation-two',
        browserId: 'browser-two',
      }),
    ),
  );
  await user.click(within(document.body).getByRole('button', { name: 'Confirm end runtime' }));
  await waitFor(() =>
    expect(end).toHaveBeenCalledWith('trip', {
      generation: 'generation-one',
      browserId: 'browser-one',
    }),
  );
  await within(document.body).findByText('Browser runtime changed; no runtime ended');
  await user.click(within(document.body).getByRole('button', { name: 'Cancel end runtime' }));
  await user.click(within(document.body).getByRole('button', { name: 'End runtime' }));
  await user.click(within(document.body).getByRole('button', { name: 'Confirm end runtime' }));
  return { end, socket };
}

export async function checkTheBrowserLosesConfirmationOfAnAction({
  end,
  socket,
}: Awaited<ReturnType<typeof theBrowserLosesConfirmationOfAnAction>>) {
  await waitFor(() =>
    expect(end).toHaveBeenLastCalledWith('trip', {
      generation: 'generation-two',
      browserId: 'browser-two',
    }),
  );
  expect(end).toHaveBeenCalledTimes(2);
  expect(socket.sent.some((message) => message.type === 'input')).toBe(false);
}
