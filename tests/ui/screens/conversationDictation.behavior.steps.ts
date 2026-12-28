import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When('I dictate into an edited draft', { timeout: 15000 }, async function (this: InteractionWorld) {
  const { dictateIntoAnEditedDraft } = await import('./conversationDictation.interaction.tsx');
  this.result = await dictateIntoAnEditedDraft(this.cleanup);
});

Then(
  'Matato transcribes raw audio into the latest editable draft without sending a turn',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationDictation.interaction.tsx').dictateIntoAnEditedDraft
    >,
  ) {
    const { checkDictateIntoAnEditedDraft } =
      await import('./conversationDictation.interaction.tsx');
    await checkDictateIntoAnEditedDraft(this.result);
  },
);

When(
  'microphone permission or transcription setup fails',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { microphonePermissionOrTranscriptionSetupFails } =
      await import('./conversationDictation.interaction.tsx');
    this.result = await microphonePermissionOrTranscriptionSetupFails(this.cleanup);
  },
);

Then(
  'Matato preserves the draft when the microphone is denied or the gateway needs setup',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationDictation.interaction.tsx').microphonePermissionOrTranscriptionSetupFails
    >,
  ) {
    const { checkMicrophonePermissionOrTranscriptionSetupFails } =
      await import('./conversationDictation.interaction.tsx');
    await checkMicrophonePermissionOrTranscriptionSetupFails(this.result);
  },
);

When(
  'I change conversations during transcription',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { changeConversationsDuringTranscription } =
      await import('./conversationDictation.interaction.tsx');
    await changeConversationsDuringTranscription(this.cleanup);
  },
);

Then(
  'Matato cancels the upload when the conversation changes and ignores its late transcript',
  { timeout: 15000 },
  async function () {
    const { checkChangeConversationsDuringTranscription } =
      await import('./conversationDictation.interaction.tsx');
    await checkChangeConversationsDuringTranscription();
  },
);

When(
  'microphone permission arrives after cancellation',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { microphonePermissionArrivesAfterCancellation } =
      await import('./conversationDictation.interaction.tsx');
    this.result = await microphonePermissionArrivesAfterCancellation(this.cleanup);
  },
);

Then(
  'Matato releases a microphone granted after cancellation without uploading audio',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationDictation.interaction.tsx').microphonePermissionArrivesAfterCancellation
    >,
  ) {
    const { checkMicrophonePermissionArrivesAfterCancellation } =
      await import('./conversationDictation.interaction.tsx');
    await checkMicrophonePermissionArrivesAfterCancellation(this.result);
  },
);

When(
  'dictation exceeds its time and size budgets',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { dictationExceedsItsTimeAndSizeBudgets } =
      await import('./conversationDictation.interaction.tsx');
    this.result = await dictationExceedsItsTimeAndSizeBudgets(this.cleanup);
  },
);

Then(
  'Matato stops at two minutes and refuses to upload a recording over 10 MiB',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationDictation.interaction.tsx').dictationExceedsItsTimeAndSizeBudgets
    >,
  ) {
    const { checkDictationExceedsItsTimeAndSizeBudgets } =
      await import('./conversationDictation.interaction.tsx');
    await checkDictationExceedsItsTimeAndSizeBudgets(this.result);
  },
);

When(
  'audio suspends during microphone setup',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { audioSuspendsDuringMicrophoneSetup } =
      await import('./conversationDictation.interaction.tsx');
    this.result = await audioSuspendsDuringMicrophoneSetup(this.cleanup);
  },
);

Then(
  'Matato releases a microphone granted after audio suspends during setup',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./conversationDictation.interaction.tsx').audioSuspendsDuringMicrophoneSetup
    >,
  ) {
    const { checkAudioSuspendsDuringMicrophoneSetup } =
      await import('./conversationDictation.interaction.tsx');
    await checkAudioSuspendsDuringMicrophoneSetup(this.result);
  },
);
