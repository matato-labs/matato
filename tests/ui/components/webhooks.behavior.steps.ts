import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I edit a webhook and cancel then confirm removal',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { editAWebhookAndCancelThenConfirmRemoval } = await import('./webhooks.interaction.tsx');
    this.result = await editAWebhookAndCancelThenConfirmRemoval();
  },
);

Then(
  'Matato edits an eagerly loaded webhook and cancels then confirms deletion',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./webhooks.interaction.tsx').editAWebhookAndCancelThenConfirmRemoval
    >,
  ) {
    const { checkEditAWebhookAndCancelThenConfirmRemoval } =
      await import('./webhooks.interaction.tsx');
    await checkEditAWebhookAndCancelThenConfirmRemoval(this.result);
  },
);
