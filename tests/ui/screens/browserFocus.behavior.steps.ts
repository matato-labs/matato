import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'browser discovery opens fullscreen at {string} pixels',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { browserDiscoveryOpensFullscreenAtVariantPixels } =
      await import('./browserFocus.interaction.tsx');
    this.result = await browserDiscoveryOpensFullscreenAtVariantPixels(variant);
  },
);

Then(
  'focus leaves the hidden composer',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./browserFocus.interaction.tsx').browserDiscoveryOpensFullscreenAtVariantPixels
    >,
  ) {
    const { checkBrowserDiscoveryOpensFullscreenAtVariantPixels } =
      await import('./browserFocus.interaction.tsx');
    await checkBrowserDiscoveryOpensFullscreenAtVariantPixels(this.result);
  },
);

When(
  'the app returns from the background during discovery',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theAppReturnsFromTheBackgroundDuringDiscovery } =
      await import('./browserFocus.interaction.tsx');
    await theAppReturnsFromTheBackgroundDuringDiscovery();
  },
);

Then(
  'Matato ignores discovery received while hidden and permits discovery again in the foreground',
  { timeout: 15000 },
  async function () {
    const { checkTheAppReturnsFromTheBackgroundDuringDiscovery } =
      await import('./browserFocus.interaction.tsx');
    await checkTheAppReturnsFromTheBackgroundDuringDiscovery();
  },
);
