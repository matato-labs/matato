import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I copy a secret with clipboard access {string}',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { copyASecretWithClipboardAccessVariant } = await import('./common.interaction.tsx');
    this.result = await copyASecretWithClipboardAccessVariant(variant);
  },
);

Then(
  'the secret is copied to the browser clipboard',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./common.interaction.tsx').copyASecretWithClipboardAccessVariant>,
  ) {
    const { checkCopyASecretWithClipboardAccessVariant } = await import('./common.interaction.tsx');
    await checkCopyASecretWithClipboardAccessVariant(this.result);
  },
);

When(
  'the local clipboard fallback fails',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theLocalClipboardFallbackFails } = await import('./common.interaction.tsx');
    await theLocalClipboardFallbackFails();
  },
);

Then(
  'Matato reports failed local copying without leaving a temporary field',
  { timeout: 15000 },
  async function () {
    const { checkTheLocalClipboardFallbackFails } = await import('./common.interaction.tsx');
    await checkTheLocalClipboardFallbackFails();
  },
);
