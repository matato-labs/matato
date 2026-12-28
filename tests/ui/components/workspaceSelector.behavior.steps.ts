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

When(
  'I select the office server and try switching again while it connects',
  async function (this: InteractionWorld) {
    const { switchMachine } = await import('./workspaceSelector.interaction.tsx');
    this.result = await switchMachine();
  },
);

Then(
  'the selector closes with focus restored and the office server selected',
  async function (
    this: ResultOf<typeof import('./workspaceSelector.interaction.tsx').switchMachine>,
  ) {
    const { checkSwitchMachine } = await import('./workspaceSelector.interaction.tsx');
    await checkSwitchMachine(this.result);
  },
);

When(
  'I open the machine list during a pending connection',
  async function (this: InteractionWorld) {
    const { showPendingMachine } = await import('./workspaceSelector.interaction.tsx');
    this.result = await showPendingMachine();
  },
);

Then(
  'all machine choices are disabled',
  async function (
    this: ResultOf<typeof import('./workspaceSelector.interaction.tsx').showPendingMachine>,
  ) {
    const { checkShowPendingMachine } = await import('./workspaceSelector.interaction.tsx');
    await checkShowPendingMachine(this.result);
  },
);

When('I retry a failed workspace list request', async function (this: InteractionWorld) {
  const { retryDiscovery } = await import('./workspaceSelector.interaction.tsx');
  this.result = await retryDiscovery();
});

Then(
  'the local machine appears and the error clears after one retry',
  async function (
    this: ResultOf<typeof import('./workspaceSelector.interaction.tsx').retryDiscovery>,
  ) {
    const { checkRetryDiscovery } = await import('./workspaceSelector.interaction.tsx');
    await checkRetryDiscovery(this.result);
  },
);
