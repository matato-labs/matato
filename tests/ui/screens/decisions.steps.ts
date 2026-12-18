import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from 'expect';

import { timestamp } from '../../support/ui/fixtures.ts';
import { controlSession } from '../../support/ui/socket.ts';
import type { DomWorld } from '../dom.steps.ts';

Given<DomWorld>('Voice has a saved OpenAI key', function () {
  const { mocks, api } = this.ui;
  const providers = [
    { id: 'openai', label: 'OpenAI', keyName: 'OPENAI_API_KEY', sharedWith: 'Voice' },
  ];
  mocks
    .spyOn(api, 'decisionSettings')
    .mockResolvedValueOnce({ provider: 'openai', providers })
    .mockResolvedValue({ provider: null, providers });
  mocks.spyOn(api, 'selectDecisionProvider').mockResolvedValue();
  mocks.spyOn(api, 'secrets').mockResolvedValue({
    configured: true,
    secrets: [{ key: 'OPENAI_API_KEY', updated_at: timestamp }],
  });
  controlSession();
});

When<DomWorld>('I open Decisions in Settings', async function () {
  const { settings, user, screen } = this.ui;
  settings();
  await user.click(screen.getByRole('link', { name: 'Decisions' }));
});

Then<DomWorld>('I can replace the key but cannot read it', async function () {
  const { screen } = this.ui;
  expect(await screen.findByRole('button', { name: 'Replace OpenAI key' })).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('OpenAI API key').value).toBe('');
});

When<DomWorld>('I turn off the decision provider', async function () {
  const { screen, user } = this.ui;
  await user.selectOptions(screen.getByLabelText('Decision provider'), 'Off');
});

Then<DomWorld>('Settings clears the provider and hides the key field', function () {
  expect(this.ui.api.selectDecisionProvider).toHaveBeenCalledWith(null);
  expect(this.ui.screen.queryByLabelText('OpenAI API key')).toBeNull();
});
