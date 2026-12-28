import { act, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { mocked } from 'jest-mock';
import { App } from '../../../src/ui/App.tsx';
import { api } from '../../../src/ui/api.ts';
import { ThemeProvider } from '../../../src/ui/components/theme.tsx';
import { SettingsScreen } from '../../../src/ui/screens/settings.tsx';
import { desktop } from '../../support/ui/desktop.ts';
import { configuration, timestamp } from '../../support/ui/fixtures.ts';
import { stubGlobal } from '../../support/ui/globals.ts';
import { mocks } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';
import { controlSession } from '../../support/ui/socket.ts';

export async function enableNotificationsBeforeTheWorkerIsReady() {
  const sockets = controlSession();
  const showNotification = mocks
    .fn<ServiceWorkerRegistration['showNotification']>()
    .mockResolvedValue(undefined);
  const access: { permission: NotificationPermission } = { permission: 'default' };
  const requestPermission = mocks.fn(
    async (): Promise<NotificationPermission> => (access.permission = 'granted'),
  );
  stubGlobal('Notification', {
    get permission() {
      return access.permission;
    },
    requestPermission,
  });
  let activate!: (registration: { showNotification: typeof showNotification }) => void;
  const ready = new Promise<{ showNotification: typeof showNotification }>((resolve) => {
    activate = resolve;
  });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { register: async () => ({}), ready },
  });
  return { requestPermission, activate, showNotification, sockets, access };
}

export async function checkEnableNotificationsBeforeTheWorkerIsReady({
  requestPermission,
  activate,
  showNotification,
  sockets,
  access,
}: Awaited<ReturnType<typeof enableNotificationsBeforeTheWorkerIsReady>>) {
  try {
    renderUi(<App />, '/settings');
    expect(requestPermission).not.toHaveBeenCalled();
    const user = userEvent.setup({ document });
    await user.click(within(document.body).getByRole('button', { name: 'Enable notifications' }));
    expect(within(document.body).getByRole('status').textContent).toBe('Preparing notifications…');
    activate({ showNotification });
    expect(await within(document.body).findByText('Notifications are on.')).toBeTruthy();

    const socket = sockets.find(({ url }) => new URL(url).pathname === '/api/ui/completions')!;
    await act(async () => {
      socket.onmessage?.(
        new MessageEvent('message', { data: '376189bf-67aa-486b-9cf3-6101e3990ec9' }),
      );
    });
    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(showNotification).toHaveBeenCalledWith(
      'Matato',
      expect.objectContaining({ body: 'A bot finished work.', icon: '/appIcon.png' }),
    );

    access.permission = 'denied';
    fireEvent.focus(window);
    expect(within(document.body).queryByText('Notifications are on.')).toBeNull();
    expect(within(document.body).getByText(/Allow notifications in your browser/)).toBeTruthy();
    expect(requestPermission).toHaveBeenCalledTimes(1);
  } finally {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  }
}

export async function notificationRegistrationFailsOnLoad() {
  const requestPermission = mocks.fn();
  stubGlobal('Notification', { permission: 'granted', requestPermission });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { register: async () => Promise.reject(new Error('Worker unavailable')) },
  });
  return { requestPermission };
}

export async function checkNotificationRegistrationFailsOnLoad({
  requestPermission,
}: Awaited<ReturnType<typeof notificationRegistrationFailsOnLoad>>) {
  try {
    renderUi(<SettingsScreen />, '/settings');
    expect((await within(document.body).findByRole('alert')).textContent).toContain(
      'Could not enable',
    );
    expect(within(document.body).queryByText('Notifications are on.')).toBeNull();
    expect(requestPermission).not.toHaveBeenCalled();
  } finally {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  }
}

export async function aNotificationArrivesAfterTheAppCloses() {
  const sockets = controlSession();
  const showNotification = mocks
    .fn<ServiceWorkerRegistration['showNotification']>()
    .mockResolvedValue(undefined);
  let activate!: (registration: { showNotification: typeof showNotification }) => void;
  const ready = new Promise<{ showNotification: typeof showNotification }>((resolve) => {
    activate = resolve;
  });
  stubGlobal('Notification', { permission: 'granted' });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { register: async () => ({}), ready },
  });
  return { sockets, activate, showNotification };
}

export async function checkANotificationArrivesAfterTheAppCloses({
  sockets,
  activate,
  showNotification,
}: Awaited<ReturnType<typeof aNotificationArrivesAfterTheAppCloses>>) {
  try {
    const app = renderUi(<App />, '/missing');
    await act(async () => {
      sockets[0]?.onmessage?.(
        new MessageEvent('message', { data: '376189bf-67aa-486b-9cf3-6101e3990ec9' }),
      );
    });
    app.unmount();
    await act(async () => activate({ showNotification }));
    expect(showNotification).not.toHaveBeenCalled();
  } finally {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  }
}

export async function theDesktopReceivesValidAndInvalidCompletionIDs() {
  const sockets = controlSession();
  const notifyBotCompleted = mocks.fn(async () => {});
  Object.assign(desktop(), { notifyBotCompleted });
  renderUi(<App />, '/settings');
  const socket = sockets.find(({ url }) => new URL(url).pathname === '/api/ui/completions')!;

  await act(async () => {
    socket.onmessage?.(new MessageEvent('message', { data: 'a'.repeat(36) }));
  });
  expect(notifyBotCompleted).not.toHaveBeenCalled();

  await act(async () => {
    socket.onmessage?.(
      new MessageEvent('message', { data: '376189bf-67aa-486b-9cf3-6101e3990ec9' }),
    );
  });
  return { notifyBotCompleted };
}

export async function checkTheDesktopReceivesValidAndInvalidCompletionIDs({
  notifyBotCompleted,
}: Awaited<ReturnType<typeof theDesktopReceivesValidAndInvalidCompletionIDs>>) {
  expect(notifyBotCompleted.mock.calls).toEqual([[]]);
}

export async function remountAndCorrectRejectedSettings() {
  const request = mocks
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: 'Timezone unavailable',
          errors: { timezone: ['Choose another timezone'] },
        }),
        { status: 422 },
      ),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  stubGlobal('fetch', request);
  const tree = (
    <ThemeProvider>
      <SettingsScreen />
    </ThemeProvider>
  );
  const ui = renderUi(tree, '/settings');
  const timezone = await within(document.body).findByRole<HTMLInputElement>('combobox', {
    name: 'Timezone',
  });
  const user = userEvent.setup({ document });
  fireEvent.change(timezone, { target: { value: 'Asia/Tokyo' } });
  expect(request).not.toHaveBeenCalled();
  await user.click(within(document.body).getByRole('button', { name: 'Save defaults' }));
  expect(within(document.body).getByRole('alert').textContent).toBe('Timezone unavailable');
  expect(timezone.value).toBe('Asia/Tokyo');
  expect(document.activeElement).toBe(timezone);
  expect(timezone.getAttribute('aria-invalid')).toBe('true');
  expect(request).toHaveBeenCalledWith(
    '/api/ui/settings',
    expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ ...configuration, timezone: 'Asia/Tokyo' }),
    }),
  );
  act(() => window.dispatchEvent(new Event('pagehide')));
  ui.unmount();

  renderUi(tree, '/settings');
  await within(document.body).findByText('Recovered your unsaved settings draft.');
  const recovered = within(document.body).getByRole<HTMLInputElement>('combobox', {
    name: 'Timezone',
  });
  expect(recovered.value).toBe('Asia/Tokyo');
  fireEvent.change(recovered, { target: { value: 'UTC' } });
  await user.click(within(document.body).getByRole('button', { name: 'Save defaults' }));
  await within(document.body).findByText('Project defaults saved');
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith(
    '/api/ui/settings',
    expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ ...configuration, timezone: 'UTC' }),
    }),
  );
  const key = `pi-form-draft:${JSON.stringify([location.origin, 'web', 'settings:defaults'])}`;
  return { key };
}

export async function checkRemountAndCorrectRejectedSettings({
  key,
}: Awaited<ReturnType<typeof remountAndCorrectRejectedSettings>>) {
  expect(localStorage.getItem(key)).toBeNull();
}

export async function manageTheVoiceKeyFromSettings() {
  const openai = { key: 'OPENAI_API_KEY', updated_at: timestamp };
  mocked(api.secrets)
    .mockResolvedValueOnce({ secrets: [], configured: true })
    .mockResolvedValue({ secrets: [openai], configured: true });
  const request = mocks
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ error: 'test-openai-key' }, { status: 500 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  stubGlobal('fetch', request);
  controlSession();
  const { container } = renderUi(<App />, '/settings');
  const user = userEvent.setup({ document });
  await user.click(within(document.body).getByRole('link', { name: 'Voice' }));

  const openaiKey = await within(document.body).findByLabelText<HTMLInputElement>('OpenAI API key');
  const click = (name: string) => user.click(within(document.body).getByRole('button', { name }));
  expect(
    within(document.body).getByRole('link', { name: 'Voice' }).getAttribute('aria-current'),
  ).toBe('page');
  expect(within(document.body).queryByRole('combobox')).toBeNull();
  expect(within(document.body).queryByLabelText('Groq API key')).toBeNull();
  expect(openaiKey.placeholder).toBe('');
  expect(openaiKey.value).toBe('');
  expect(openaiKey.type).toBe('password');

  await user.type(openaiKey, 'initial-key');
  await click('Save OpenAI key');
  expect(await within(document.body).findByText('OpenAI key saved')).toBeTruthy();
  expect(
    await within(document.body).findByRole('button', { name: 'Replace OpenAI key' }),
  ).toBeTruthy();
  expect(openaiKey.placeholder).toBe('••••••••');
  expect(request).toHaveBeenLastCalledWith(
    '/api/ui/secrets/OPENAI_API_KEY',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ value: 'initial-key' }),
      headers: expect.objectContaining({ 'If-None-Match': '*' }),
    }),
  );
  expect(openaiKey.value).toBe('');

  fireEvent.change(openaiKey, { target: { value: 'test-openai-key' } });
  await click('Replace OpenAI key');
  expect(document.activeElement).toBe(
    within(document.body).getByRole('button', { name: 'Cancel replacement' }),
  );
  await click('Cancel replacement');
  expect(openaiKey.value).toBe('test-openai-key');
  await click('Replace OpenAI key');
  expect(request).toHaveBeenCalledTimes(1);
  await click('Confirm OpenAI key replacement');
  expect((await within(document.body).findByRole('alert')).textContent).toContain(
    'Could not save OPENAI_API_KEY',
  );
  expect(container.innerHTML).not.toContain('test-openai-key');
  act(() => window.dispatchEvent(new Event('pagehide')));
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('test-openai-key');

  await click('Replace OpenAI key');
  await click('Confirm OpenAI key replacement');
  return { request, openaiKey };
}

export async function checkManageTheVoiceKeyFromSettings({
  request,
  openaiKey,
}: Awaited<ReturnType<typeof manageTheVoiceKeyFromSettings>>) {
  expect(await within(document.body).findByText('OpenAI key saved')).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith(
    '/api/ui/secrets/OPENAI_API_KEY',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ value: 'test-openai-key' }),
      headers: expect.not.objectContaining({ 'If-None-Match': '*' }),
    }),
  );
  expect(openaiKey.value).toBe('');
}
