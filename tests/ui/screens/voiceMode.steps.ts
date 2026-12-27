import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import type { DomWorld } from '../dom.steps.ts';

const apiMode = 'OpenAI Realtime API';
const nativeMode = 'Native Voice (Codex, experimental)';

Given<DomWorld>('Voice settings default to the OpenAI Realtime API', async function () {
  const { mocks, api, settings, user, screen } = this.ui;
  mocks.spyOn(api, 'secrets').mockResolvedValue({ configured: true, secrets: [] });
  settings();
  await user.click(screen.getByRole('link', { name: 'Voice' }));
  expect(screen.getByRole('radio', { name: apiMode, checked: true })).toBeTruthy();
});

When<DomWorld>('saving my Native Voice selection fails', async function () {
  const { mocks, user, screen } = this.ui;
  mocks.spyOn(window.Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new DOMException('Storage full', 'QuotaExceededError');
  });
  await user.click(screen.getByRole('radio', { name: nativeMode }));
});

Then<DomWorld>('Voice settings warn me and keep the API radio selected', function () {
  const { screen } = this.ui;
  expect(screen.getByRole('radio', { name: apiMode, checked: true })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('Could not save');
});

When<DomWorld>('I select Native Voice again', async function () {
  const { user, screen } = this.ui;
  await user.click(screen.getByRole('radio', { name: nativeMode }));
});

Then<DomWorld>('the Native Voice radio and saved preference agree', function () {
  const { screen } = this.ui;
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('radio', { name: nativeMode, checked: true })).toBeTruthy();
  expect(window.localStorage.getItem('matato.voiceMode')).toBe('native');
});

When<DomWorld>('I start a call while the voice preference is unreadable', async function () {
  this.ui.mocks.spyOn(window.Storage.prototype, 'getItem').mockImplementationOnce(() => {
    throw new DOMException('Storage blocked', 'SecurityError');
  });
  await this.ui.click('Start voice call');
});

Then<DomWorld & { mic: ReturnType<DomWorld['ui']['liveAudio']> }>(
  'the call pauses before requesting the microphone or connecting',
  async function () {
    await this.ui.screen.findByText('Paused');
    expect(this.mic.getUserMedia).not.toHaveBeenCalled();
    expect(this.ui.api.startCall).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  },
);
