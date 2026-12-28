import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'a computer connection is {string}',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { aComputerConnectionIsVariant } = await import('./workspaceSelector.interaction.tsx');
    this.result = await aComputerConnectionIsVariant(variant);
  },
);

Then(
  'the loaded computer is retained and keyboard focus recovers',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./workspaceSelector.interaction.tsx').aComputerConnectionIsVariant
    >,
  ) {
    const { checkAComputerConnectionIsVariant } =
      await import('./workspaceSelector.interaction.tsx');
    await checkAComputerConnectionIsVariant(this.result);
  },
);

When(
  'focus leaves the selector during {string}',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { focusLeavesTheSelectorDuringVariant } =
      await import('./workspaceSelector.interaction.tsx');
    this.result = await focusLeavesTheSelectorDuringVariant(variant);
  },
);

Then(
  'focus stays outside the selector',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./workspaceSelector.interaction.tsx').focusLeavesTheSelectorDuringVariant
    >,
  ) {
    const { checkFocusLeavesTheSelectorDuringVariant } =
      await import('./workspaceSelector.interaction.tsx');
    await checkFocusLeavesTheSelectorDuringVariant(this.result);
  },
);
