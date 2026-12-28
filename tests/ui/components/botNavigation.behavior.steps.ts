import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';
When(
  'I collapse a bot category and press Enter to reopen it',
  async function (this: InteractionWorld) {
    const { toggleCategory } = await import('./botNavigation.interaction.tsx');
    this.result = await toggleCategory();
  },
);

Then(
  'the category expands and its unread bot is available again',
  async function (this: ResultOf<typeof import('./botNavigation.interaction.tsx').toggleCategory>) {
    const { checkToggleCategory } = await import('./botNavigation.interaction.tsx');
    await checkToggleCategory(this.result);
  },
);
