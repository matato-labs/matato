import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I open an inactive browser panel and then a running one',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { openAnInactiveBrowserPanelAndThenARunningOne } =
      await import('./browserPanel.interaction.tsx');
    this.result = await openAnInactiveBrowserPanelAndThenARunningOne();
  },
);

Then(
  'Matato reads metadata without launching and admits only through an empty same-origin POST and first socket message',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./browserPanel.interaction.tsx').openAnInactiveBrowserPanelAndThenARunningOne
    >,
  ) {
    const { checkOpenAnInactiveBrowserPanelAndThenARunningOne } =
      await import('./browserPanel.interaction.tsx');
    await checkOpenAnInactiveBrowserPanelAndThenARunningOne(this.result);
  },
);

When(
  'I interact with the embedded browser page',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { interactWithTheEmbeddedBrowserPage } = await import('./browserPanel.interaction.tsx');
    this.result = await interactWithTheEmbeddedBrowserPage();
  },
);

Then(
  'Matato sends input directly to a page filling the sidebar, without a text form',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./browserPanel.interaction.tsx').interactWithTheEmbeddedBrowserPage
    >,
  ) {
    const { checkInteractWithTheEmbeddedBrowserPage } =
      await import('./browserPanel.interaction.tsx');
    await checkInteractWithTheEmbeddedBrowserPage(this.result);
  },
);

When(
  'the browser viewer reconnects after input',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theBrowserViewerReconnectsAfterInput } = await import('./browserPanel.interaction.tsx');
    this.result = await theBrowserViewerReconnectsAfterInput();
  },
);

Then(
  'Matato accepts new input after reconnect without replaying old input',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./browserPanel.interaction.tsx').theBrowserViewerReconnectsAfterInput
    >,
  ) {
    const { checkTheBrowserViewerReconnectsAfterInput } =
      await import('./browserPanel.interaction.tsx');
    await checkTheBrowserViewerReconnectsAfterInput(this.result);
  },
);

When(
  'a background tab starts loading',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { aBackgroundTabStartsLoading } = await import('./browserPanel.interaction.tsx');
    await aBackgroundTabStartsLoading();
  },
);

Then(
  'Matato shows loading only for the viewed tab, and clears it when that page loads',
  { timeout: 15000 },
  async function () {
    const { checkABackgroundTabStartsLoading } = await import('./browserPanel.interaction.tsx');
    await checkABackgroundTabStartsLoading();
  },
);

When(
  'the browser selection or generation changes',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theBrowserSelectionOrGenerationChanges } =
      await import('./browserPanel.interaction.tsx');
    await theBrowserSelectionOrGenerationChanges();
  },
);

Then(
  'Matato clears pixels synchronously for tab, browser, generation, and session changes and ignores late old frames',
  { timeout: 15000 },
  async function () {
    const { checkTheBrowserSelectionOrGenerationChanges } =
      await import('./browserPanel.interaction.tsx');
    await checkTheBrowserSelectionOrGenerationChanges();
  },
);

When('a selected popup disappears', { timeout: 15000 }, async function (this: InteractionWorld) {
  const { aSelectedPopupDisappears } = await import('./browserPanel.interaction.tsx');
  this.result = await aSelectedPopupDisappears();
});

Then(
  'Matato shows a surviving tab when a popup closes during selection',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./browserPanel.interaction.tsx').aSelectedPopupDisappears>,
  ) {
    const { checkASelectedPopupDisappears } = await import('./browserPanel.interaction.tsx');
    await checkASelectedPopupDisappears(this.result);
  },
);

When(
  'the document is hidden between identical still frames',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theDocumentIsHiddenBetweenIdenticalStillFrames } =
      await import('./browserPanel.interaction.tsx');
    this.result = await theDocumentIsHiddenBetweenIdenticalStillFrames();
  },
);

Then(
  'Matato acknowledges identical loaded stills but not old loads and pauses capture while the document is hidden',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./browserPanel.interaction.tsx').theDocumentIsHiddenBetweenIdenticalStillFrames
    >,
  ) {
    const { checkTheDocumentIsHiddenBetweenIdenticalStillFrames } =
      await import('./browserPanel.interaction.tsx');
    await checkTheDocumentIsHiddenBetweenIdenticalStillFrames(this.result);
  },
);

When(
  'I cancel a gesture and release physical keys',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { cancelAGestureAndReleasePhysicalKeys } = await import('./browserPanel.interaction.tsx');
    this.result = await cancelAGestureAndReleasePhysicalKeys();
  },
);

Then(
  'Matato releases canceled gestures and keys with their original physical identity',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./browserPanel.interaction.tsx').cancelAGestureAndReleasePhysicalKeys
    >,
  ) {
    const { checkCancelAGestureAndReleasePhysicalKeys } =
      await import('./browserPanel.interaction.tsx');
    await checkCancelAGestureAndReleasePhysicalKeys(this.result);
  },
);

When(
  'I send keyboard clipboard scroll and dialog input',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { sendKeyboardClipboardScrollAndDialogInput } =
      await import('./browserPanel.interaction.tsx');
    this.result = await sendKeyboardClipboardScrollAndDialogInput();
  },
);

Then(
  'Matato routes explicit keyboard, scroll, paste, and JavaScript dialog answers without accepting composition',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./browserPanel.interaction.tsx').sendKeyboardClipboardScrollAndDialogInput
    >,
  ) {
    const { checkSendKeyboardClipboardScrollAndDialogInput } =
      await import('./browserPanel.interaction.tsx');
    await checkSendKeyboardClipboardScrollAndDialogInput(this.result);
  },
);

When(
  'the browser loses confirmation of an action',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theBrowserLosesConfirmationOfAnAction } =
      await import('./browserPanel.interaction.tsx');
    this.result = await theBrowserLosesConfirmationOfAnAction();
  },
);

Then(
  'Matato blocks input with an uncertain browser and presents recovery without retrying actions',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./browserPanel.interaction.tsx').theBrowserLosesConfirmationOfAnAction
    >,
  ) {
    const { checkTheBrowserLosesConfirmationOfAnAction } =
      await import('./browserPanel.interaction.tsx');
    await checkTheBrowserLosesConfirmationOfAnAction(this.result);
  },
);
