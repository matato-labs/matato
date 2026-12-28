import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I resume after an interrupted accepted prompt',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { resumeAfterAnInterruptedAcceptedPrompt } =
      await import('./conversationResume.interaction.tsx');
    this.result = await resumeAfterAnInterruptedAcceptedPrompt();
  },
);

Then(
  'Matato keeps an accepted message in Up next, not the editor, after an interrupted run',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationResume.interaction.tsx').resumeAfterAnInterruptedAcceptedPrompt
    >,
  ) {
    const { checkResumeAfterAnInterruptedAcceptedPrompt } =
      await import('./conversationResume.interaction.tsx');
    await checkResumeAfterAnInterruptedAcceptedPrompt(this.result);
  },
);

When(
  'older work starts before a resumed queue update',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { olderWorkStartsBeforeAResumedQueueUpdate } =
      await import('./conversationResume.interaction.tsx');
    await olderWorkStartsBeforeAResumedQueueUpdate();
  },
);

Then(
  'Matato confirms a resumed prompt even if older work starts before the queue update arrives',
  { timeout: 15000 },
  async function () {
    const { checkOlderWorkStartsBeforeAResumedQueueUpdate } =
      await import('./conversationResume.interaction.tsx');
    await checkOlderWorkStartsBeforeAResumedQueueUpdate();
  },
);
