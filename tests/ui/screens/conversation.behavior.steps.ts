import { Then, When } from '@cucumber/cucumber';
import type { InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I repeat a failed validation and navigate away',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { repeatAFailedValidationAndNavigateAway } =
      await import('./conversation.interaction.tsx');
    await repeatAFailedValidationAndNavigateAway();
  },
);

Then(
  'Matato shows validation errors for five seconds from the latest attempt and clears them on navigation',
  { timeout: 15000 },
  async function () {
    const { checkRepeatAFailedValidationAndNavigateAway } =
      await import('./conversation.interaction.tsx');
    await checkRepeatAFailedValidationAndNavigateAway();
  },
);
