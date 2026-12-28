import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I resize Browser by keyboard and shrink the viewport',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { resizeBrowserByKeyboardAndShrinkTheViewport } =
      await import('./detailsResize.interaction.tsx');
    this.result = await resizeBrowserByKeyboardAndShrinkTheViewport();
  },
);

Then(
  'Matato resizes Browser by keyboard beyond Details limits and constrains it after viewport shrink',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./detailsResize.interaction.tsx').resizeBrowserByKeyboardAndShrinkTheViewport
    >,
  ) {
    const { checkResizeBrowserByKeyboardAndShrinkTheViewport } =
      await import('./detailsResize.interaction.tsx');
    await checkResizeBrowserByKeyboardAndShrinkTheViewport(this.result);
  },
);
