import { Then, When } from '@cucumber/cucumber';
import type { InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I hover and focus compact sidebar actions',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { hoverAndFocusCompactSidebarActions } = await import('./actions.interaction.tsx');
    await hoverAndFocusCompactSidebarActions();
  },
);

Then(
  'Matato keeps compact button and link labels accessible without hover or focus tooltips',
  { timeout: 15000 },
  async function () {
    const { checkHoverAndFocusCompactSidebarActions } = await import('./actions.interaction.tsx');
    await checkHoverAndFocusCompactSidebarActions();
  },
);
