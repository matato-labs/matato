import { Before, After } from '@cucumber/cucumber';
import type { ScenarioWorld } from './behavior.ts';
import { createChannelBed } from './channels/fixtures.ts';

Before<ScenarioWorld>(
  { tags: '@behavior and not @dom', timeout: 15000 },
  async function ({ pickle }) {
    this.resources = new AsyncDisposableStack();
    if (pickle.tags.some((tag) => tag.name === '@channel')) {
      this.channelBed = await createChannelBed();
      this.resources.defer(this.channelBed.close.bind(this.channelBed));
    }
  },
);
After<ScenarioWorld>({ tags: '@behavior and not @dom', timeout: 15000 }, async function () {
  await this.resources?.disposeAsync();
});
