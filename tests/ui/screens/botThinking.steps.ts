import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';

import type { DomWorld } from '../dom.steps.ts';

Given<DomWorld>(
  'I edit a Pi bot in a workspace whose Codex model supports only high thinking',
  async function () {
    this.ui.mocks.spyOn(this.ui.api, 'models').mockResolvedValue({
      models: [
        { provider: 'codex', id: 'other', thinking_levels: ['low'] },
        { provider: 'codex', id: 'workspace', isDefault: true, thinking_levels: ['high'] },
      ],
    });
    this.ui.editBot();
    await this.ui.user.click(
      await this.ui.screen.findByText('Model overrides', { selector: 'summary' }),
    );
  },
);

When<DomWorld>(
  'I choose low thinking on another bot model and return to project default',
  async function () {
    const { user, screen } = this.ui;
    const model = screen.getByLabelText('Model');
    await user.selectOptions(model, 'codex/other');
    await user.selectOptions(screen.getByLabelText('Thinking level'), 'low');
    await user.selectOptions(model, '');
  },
);

Then<DomWorld>('the bot offers only project default and high thinking', function () {
  const levels = this.ui.screen.getByLabelText<HTMLSelectElement>('Thinking level');
  assert.deepEqual(
    Array.from(levels.options, (option) => option.value),
    ['', 'high'],
  );
  assert.equal(levels.value, '');
});
