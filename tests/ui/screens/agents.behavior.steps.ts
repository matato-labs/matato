import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I create a bot and correct a failed save',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { createABotAndCorrectAFailedSave } = await import('./agents.interaction.tsx');
    this.result = await createABotAndCorrectAFailedSave();
  },
);

Then(
  'Matato creates a bot from the workspace modal with its selected avatar and preserves failed input',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./agents.interaction.tsx').createABotAndCorrectAFailedSave>,
  ) {
    const { checkCreateABotAndCorrectAFailedSave } = await import('./agents.interaction.tsx');
    await checkCreateABotAndCorrectAFailedSave(this.result);
  },
);

When(
  'I cancel creation from route {string}',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { cancelCreationFromRouteVariant } = await import('./agents.interaction.tsx');
    this.result = await cancelCreationFromRouteVariant(variant);
  },
);

Then(
  'creation opens with the cancelled draft intact',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./agents.interaction.tsx').cancelCreationFromRouteVariant>,
  ) {
    const { checkCancelCreationFromRouteVariant } = await import('./agents.interaction.tsx');
    await checkCancelCreationFromRouteVariant(this.result);
  },
);

When(
  'I press Escape during a pending bot save',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { pressEscapeDuringAPendingBotSave } = await import('./agents.interaction.tsx');
    this.result = await pressEscapeDuringAPendingBotSave();
  },
);

Then(
  'Matato keeps background details open when Escape cannot dismiss a pending bot save',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./agents.interaction.tsx').pressEscapeDuringAPendingBotSave>,
  ) {
    const { checkPressEscapeDuringAPendingBotSave } = await import('./agents.interaction.tsx');
    await checkPressEscapeDuringAPendingBotSave(this.result);
  },
);

When(
  'the catalog arrives during bot creation',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theCatalogArrivesDuringBotCreation } = await import('./agents.interaction.tsx');
    await theCatalogArrivesDuringBotCreation();
  },
);

Then(
  'Matato keeps creation open when the workspace catalog arrives, then resumes the conversation on cancel',
  { timeout: 15000 },
  async function () {
    const { checkTheCatalogArrivesDuringBotCreation } = await import('./agents.interaction.tsx');
    await checkTheCatalogArrivesDuringBotCreation();
  },
);

When(
  'a late bot save completes with the editor {string}',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { aLateBotSaveCompletesWithTheEditorVariant } = await import('./agents.interaction.tsx');
    this.result = await aLateBotSaveCompletesWithTheEditorVariant(variant);
  },
);

Then(
  'the workspace and draft survive completion',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./agents.interaction.tsx').aLateBotSaveCompletesWithTheEditorVariant
    >,
  ) {
    const { checkALateBotSaveCompletesWithTheEditorVariant } =
      await import('./agents.interaction.tsx');
    await checkALateBotSaveCompletesWithTheEditorVariant(this.result);
  },
);
