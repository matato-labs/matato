import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I submit dropped and selected attachments',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { submitDroppedAndSelectedAttachments } =
      await import('./conversationActions.interaction.tsx');
    await submitDroppedAndSelectedAttachments();
  },
);

Then(
  'Matato picks and drops attachments, submits an image, and keeps it after rejection',
  { timeout: 15000 },
  async function () {
    const { checkSubmitDroppedAndSelectedAttachments } =
      await import('./conversationActions.interaction.tsx');
    await checkSubmitDroppedAndSelectedAttachments();
  },
);

When(
  'I submit a prompt in a {string} conversation',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { submitAPromptInAVariantConversation } =
      await import('./conversationActions.interaction.tsx');
    await submitAPromptInAVariantConversation(variant);
  },
);

Then(
  'the submission appears immediately and reconciles without reloading',
  { timeout: 15000 },
  async function () {
    const { checkSubmitAPromptInAVariantConversation } =
      await import('./conversationActions.interaction.tsx');
    await checkSubmitAPromptInAVariantConversation();
  },
);

When(
  'I submit while the first turn starts',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { submitWhileTheFirstTurnStarts } = await import('./conversationActions.interaction.tsx');
    this.result = await submitWhileTheFirstTurnStarts();
  },
);

Then(
  'Matato keeps a starting prompt in the transcript without duplicating it in the queue',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationActions.interaction.tsx').submitWhileTheFirstTurnStarts
    >,
  ) {
    const { checkSubmitWhileTheFirstTurnStarts } =
      await import('./conversationActions.interaction.tsx');
    await checkSubmitWhileTheFirstTurnStarts(this.result);
  },
);

When(
  'I retry after editing a rejected draft',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { retryAfterEditingARejectedDraft } =
      await import('./conversationActions.interaction.tsx');
    await retryAfterEditingARejectedDraft();
  },
);

Then(
  'Matato preserves the latest edited draft after rejection and retries that draft',
  { timeout: 15000 },
  async function () {
    const { checkRetryAfterEditingARejectedDraft } =
      await import('./conversationActions.interaction.tsx');
    await checkRetryAfterEditingARejectedDraft();
  },
);

When(
  'Pi rejects an optimistic submission',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { piRejectsAnOptimisticSubmission } =
      await import('./conversationActions.interaction.tsx');
    await piRejectsAnOptimisticSubmission();
  },
);

Then(
  'Matato removes optimistic feedback and restores the submitted draft when Pi rejects it',
  { timeout: 15000 },
  async function () {
    const { checkPiRejectsAnOptimisticSubmission } =
      await import('./conversationActions.interaction.tsx');
    await checkPiRejectsAnOptimisticSubmission();
  },
);

When(
  'Pi rejects a prompt after HTTP acceptance',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { piRejectsAPromptAfterHTTPAcceptance } =
      await import('./conversationActions.interaction.tsx');
    this.result = await piRejectsAPromptAfterHTTPAcceptance();
  },
);

Then(
  'Matato shows a live Pi rejection after HTTP acceptance and lets the user retry',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationActions.interaction.tsx').piRejectsAPromptAfterHTTPAcceptance
    >,
  ) {
    const { checkPiRejectsAPromptAfterHTTPAcceptance } =
      await import('./conversationActions.interaction.tsx');
    await checkPiRejectsAPromptAfterHTTPAcceptance(this.result);
  },
);

When(
  'I retry an attachment after {string}',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { retryAnAttachmentAfterVariant } = await import('./conversationActions.interaction.tsx');
    await retryAnAttachmentAfterVariant(variant);
  },
);

Then('the retry keeps the original file and clean text', { timeout: 15000 }, async function () {
  const { checkRetryAnAttachmentAfterVariant } =
    await import('./conversationActions.interaction.tsx');
  await checkRetryAnAttachmentAfterVariant();
});

When(
  'I switch conversations with a rejected document',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { switchConversationsWithARejectedDocument } =
      await import('./conversationActions.interaction.tsx');
    await switchConversationsWithARejectedDocument();
  },
);

Then(
  'Matato recovers a rejected document alongside a newer draft only once across conversation switches',
  { timeout: 15000 },
  async function () {
    const { checkSwitchConversationsWithARejectedDocument } =
      await import('./conversationActions.interaction.tsx');
    await checkSwitchConversationsWithARejectedDocument();
  },
);

When(
  'a repeated prompt appears in fresh history',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { aRepeatedPromptAppearsInFreshHistory } =
      await import('./conversationActions.interaction.tsx');
    this.result = await aRepeatedPromptAppearsInFreshHistory();
  },
);

Then(
  'Matato reconciles a repeated prompt against new history, not an older identical message',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationActions.interaction.tsx').aRepeatedPromptAppearsInFreshHistory
    >,
  ) {
    const { checkARepeatedPromptAppearsInFreshHistory } =
      await import('./conversationActions.interaction.tsx');
    await checkARepeatedPromptAppearsInFreshHistory(this.result);
  },
);

When(
  'the transcript echoes a capped {string} submission',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { theTranscriptEchoesACappedVariantSubmission } =
      await import('./conversationActions.interaction.tsx');
    this.result = await theTranscriptEchoesACappedVariantSubmission(variant);
  },
);

Then(
  'the capped echo allows later sends',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationActions.interaction.tsx').theTranscriptEchoesACappedVariantSubmission
    >,
  ) {
    const { checkTheTranscriptEchoesACappedVariantSubmission } =
      await import('./conversationActions.interaction.tsx');
    await checkTheTranscriptEchoesACappedVariantSubmission(this.result);
  },
);

When(
  'I edit and abort a queued image',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { editAndAbortAQueuedImage } = await import('./conversationQueue.interaction.tsx');
    this.result = await editAndAbortAQueuedImage();
  },
);

Then(
  'Matato blocks image queue editing and warns that an abort only restores text',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./conversationQueue.interaction.tsx').editAndAbortAQueuedImage>,
  ) {
    const { checkEditAndAbortAQueuedImage } = await import('./conversationQueue.interaction.tsx');
    await checkEditAndAbortAQueuedImage(this.result);
  },
);

When(
  'Pi rejects an admitted image follow-up',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { piRejectsAnAdmittedImageFollowup } =
      await import('./conversationQueue.interaction.tsx');
    this.result = await piRejectsAnAdmittedImageFollowup();
  },
);

Then(
  'Matato warns about reattachment when Pi rejects an admitted image follow-up',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationQueue.interaction.tsx').piRejectsAnAdmittedImageFollowup
    >,
  ) {
    const { checkPiRejectsAnAdmittedImageFollowup } =
      await import('./conversationQueue.interaction.tsx');
    await checkPiRejectsAnAdmittedImageFollowup(this.result);
  },
);

When(
  'I edit a queued turn from the conversation',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { editAQueuedTurnFromTheConversation } =
      await import('./conversationQueue.interaction.tsx');
    this.result = await editAQueuedTurnFromTheConversation();
  },
);

Then(
  'Matato edits a queued turn through the API and returns focus to the latest draft',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationQueue.interaction.tsx').editAQueuedTurnFromTheConversation
    >,
  ) {
    const { checkEditAQueuedTurnFromTheConversation } =
      await import('./conversationQueue.interaction.tsx');
    await checkEditAQueuedTurnFromTheConversation(this.result);
  },
);

When(
  'I answer a dialog during a refresh',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { answerADialogDuringARefresh } = await import('./conversationQueue.interaction.tsx');
    this.result = await answerADialogDuringARefresh();
  },
);

Then(
  'Matato answers an extension dialog once and restores composer focus after refresh removes it',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationQueue.interaction.tsx').answerADialogDuringARefresh
    >,
  ) {
    const { checkAnswerADialogDuringARefresh } =
      await import('./conversationQueue.interaction.tsx');
    await checkAnswerADialogDuringARefresh(this.result);
  },
);
