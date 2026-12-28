import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I edit and submit the {string} composer',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { editAndSubmitTheVariantComposer } = await import('./composer.interaction.tsx');
    this.result = await editAndSubmitTheVariantComposer(variant);
  },
);

Then(
  'the composer expands and resets after sending',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./composer.interaction.tsx').editAndSubmitTheVariantComposer>,
  ) {
    const { checkEditAndSubmitTheVariantComposer } = await import('./composer.interaction.tsx');
    await checkEditAndSubmitTheVariantComposer(this.result);
  },
);
