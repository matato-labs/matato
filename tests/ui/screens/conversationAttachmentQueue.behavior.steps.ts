import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I resend edited text with an attachment',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { resendEditedTextWithAnAttachment } =
      await import('./conversationAttachmentQueue.interaction.tsx');
    this.result = await resendEditedTextWithAnAttachment();
  },
);

Then(
  'Matato shows added text when resending an edited queued message with an attachment',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationAttachmentQueue.interaction.tsx').resendEditedTextWithAnAttachment
    >,
  ) {
    const { checkResendEditedTextWithAnAttachment } =
      await import('./conversationAttachmentQueue.interaction.tsx');
    await checkResendEditedTextWithAnAttachment(this.result);
  },
);
