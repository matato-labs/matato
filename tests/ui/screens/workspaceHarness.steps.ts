import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';

import type { DomWorld } from '../dom.steps.ts';

type Workspace = DomWorld & { saved?: DomWorld['ui']['configuration'] };

Given<Workspace>(
  'Pi settings with medium thinking and a Codex default supporting only high thinking',
  async function () {
    const { api, mocks, models, settings, screen } = this.ui;
    mocks.spyOn(api, 'models').mockImplementation(async (_, harness) => ({
      models:
        harness === 'codex'
          ? [{ provider: 'codex', id: 'test', isDefault: true, thinking_levels: ['high'] }]
          : models,
    }));
    mocks.spyOn(api, 'saveSettings').mockImplementation(async (value) => {
      this.saved = value;
    });
    settings();
    await screen.findByRole('option', { name: 'Claude Sonnet (anthropic)' });
  },
);

When<Workspace>('I switch the workspace harness to Codex in Settings', async function () {
  const { user, screen } = this.ui;
  await user.selectOptions(screen.getByLabelText('Harness'), 'codex');
  await screen.findByRole('option', { name: 'test (codex)' });
});

Then<Workspace>('Settings offers only high thinking and no Pi model', function () {
  const { screen } = this.ui;
  const levels = screen.getByLabelText<HTMLSelectElement>('Thinking level');
  assert.deepEqual(
    Array.from(levels.options, (option) => option.value),
    ['high'],
  );
  assert.equal(screen.queryByRole('option', { name: 'Claude Sonnet (anthropic)' }), null);
  assert.equal(this.saved, undefined);
});

Then<Workspace>('saving workspace defaults stores Codex with high thinking', async function () {
  await this.ui.click('Save defaults');
  assert.deepEqual(this.saved, {
    ...this.ui.configuration,
    harness: 'codex',
    model: null,
    thinking_level: 'high',
  });
});
