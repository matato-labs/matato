import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I cancel and then confirm automation removal',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { cancelAndThenConfirmAutomationRemoval } = await import('./navigation.interaction.tsx');
    this.result = await cancelAndThenConfirmAutomationRemoval();
  },
);

Then(
  'Matato cancels then confirms direct automation deletion and explains conversation preservation',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./navigation.interaction.tsx').cancelAndThenConfirmAutomationRemoval
    >,
  ) {
    const { checkCancelAndThenConfirmAutomationRemoval } =
      await import('./navigation.interaction.tsx');
    await checkCancelAndThenConfirmAutomationRemoval(this.result);
  },
);

When(
  'I repeat deletion before a catalog refresh',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { repeatDeletionBeforeACatalogRefresh } = await import('./navigation.interaction.tsx');
    this.result = await repeatDeletionBeforeACatalogRefresh();
  },
);

Then(
  'Matato does not delete an already deleted automation while the catalog refresh is delayed',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./navigation.interaction.tsx').repeatDeletionBeforeACatalogRefresh
    >,
  ) {
    const { checkRepeatDeletionBeforeACatalogRefresh } =
      await import('./navigation.interaction.tsx');
    await checkRepeatDeletionBeforeACatalogRefresh(this.result);
  },
);

When(
  'automation removal fails in navigation',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { automationRemovalFailsInNavigation } = await import('./navigation.interaction.tsx');
    await automationRemovalFailsInNavigation();
  },
);

Then(
  'Matato keeps an automation available for retry when deletion fails',
  { timeout: 15000 },
  async function () {
    const { checkAutomationRemovalFailsInNavigation } =
      await import('./navigation.interaction.tsx');
    await checkAutomationRemovalFailsInNavigation();
  },
);

When('I submit a category name with surrounding spaces', async function (this: InteractionWorld) {
  const { addCategory } = await import('./navigation.interaction.tsx');
  this.result = await addCategory();
});

Then(
  'the sidebar lists the trimmed category and closes the editor',
  async function (this: ResultOf<typeof import('./navigation.interaction.tsx').addCategory>) {
    const { checkAddCategory } = await import('./navigation.interaction.tsx');
    await checkAddCategory(this.result);
  },
);
