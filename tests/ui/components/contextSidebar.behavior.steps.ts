import { Then, When } from '@cucumber/cucumber';
import type { InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I open bot confirmation controls in a compact sidebar',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { openBotConfirmationControlsInACompactSidebar } =
      await import('./contextSidebar.interaction.tsx');
    await openBotConfirmationControlsInACompactSidebar();
  },
);

Then(
  'Matato keeps bot save and delete confirmation labels visible on desktop in the compact sidebar',
  { timeout: 15000 },
  async function () {
    const { checkOpenBotConfirmationControlsInACompactSidebar } =
      await import('./contextSidebar.interaction.tsx');
    await checkOpenBotConfirmationControlsInACompactSidebar();
  },
);
