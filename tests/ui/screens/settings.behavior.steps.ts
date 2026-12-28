import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I enable notifications before the worker is ready',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { enableNotificationsBeforeTheWorkerIsReady } =
      await import('./settings.interaction.tsx');
    this.result = await enableNotificationsBeforeTheWorkerIsReady();
  },
);

Then(
  'Matato delivers bot notices after browser permission and worker readiness',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./settings.interaction.tsx').enableNotificationsBeforeTheWorkerIsReady
    >,
  ) {
    const { checkEnableNotificationsBeforeTheWorkerIsReady } =
      await import('./settings.interaction.tsx');
    await checkEnableNotificationsBeforeTheWorkerIsReady(this.result);
  },
);

When(
  'notification registration fails on load',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { notificationRegistrationFailsOnLoad } = await import('./settings.interaction.tsx');
    this.result = await notificationRegistrationFailsOnLoad();
  },
);

Then(
  'Matato reports unavailable bot notices on load when permission exists but registration fails',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./settings.interaction.tsx').notificationRegistrationFailsOnLoad>,
  ) {
    const { checkNotificationRegistrationFailsOnLoad } = await import('./settings.interaction.tsx');
    await checkNotificationRegistrationFailsOnLoad(this.result);
  },
);

When(
  'a notification arrives after the app closes',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { aNotificationArrivesAfterTheAppCloses } = await import('./settings.interaction.tsx');
    this.result = await aNotificationArrivesAfterTheAppCloses();
  },
);

Then(
  'Matato does not display a pending browser notice after the app unmounts',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./settings.interaction.tsx').aNotificationArrivesAfterTheAppCloses
    >,
  ) {
    const { checkANotificationArrivesAfterTheAppCloses } =
      await import('./settings.interaction.tsx');
    await checkANotificationArrivesAfterTheAppCloses(this.result);
  },
);

When(
  'the desktop receives valid and invalid completion IDs',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theDesktopReceivesValidAndInvalidCompletionIDs } =
      await import('./settings.interaction.tsx');
    this.result = await theDesktopReceivesValidAndInvalidCompletionIDs();
  },
);

Then(
  'Matato shows a desktop notice only for a valid completion ID',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./settings.interaction.tsx').theDesktopReceivesValidAndInvalidCompletionIDs
    >,
  ) {
    const { checkTheDesktopReceivesValidAndInvalidCompletionIDs } =
      await import('./settings.interaction.tsx');
    await checkTheDesktopReceivesValidAndInvalidCompletionIDs(this.result);
  },
);

When(
  'I remount and correct rejected settings',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { remountAndCorrectRejectedSettings } = await import('./settings.interaction.tsx');
    this.result = await remountAndCorrectRejectedSettings();
  },
);

Then(
  'Matato preserves a rejected settings draft across remount, focuses the invalid field, and saves a correction',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./settings.interaction.tsx').remountAndCorrectRejectedSettings>,
  ) {
    const { checkRemountAndCorrectRejectedSettings } = await import('./settings.interaction.tsx');
    await checkRemountAndCorrectRejectedSettings(this.result);
  },
);

When(
  'I manage the voice key from Settings',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { manageTheVoiceKeyFromSettings } = await import('./settings.interaction.tsx');
    this.result = await manageTheVoiceKeyFromSettings();
  },
);

Then(
  'Matato opens Voice from Settings and manages the write-only OpenAI key for dictation and Listen',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./settings.interaction.tsx').manageTheVoiceKeyFromSettings>,
  ) {
    const { checkManageTheVoiceKeyFromSettings } = await import('./settings.interaction.tsx');
    await checkManageTheVoiceKeyFromSettings(this.result);
  },
);
