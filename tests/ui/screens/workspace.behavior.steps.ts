import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When('I switch and close bot tabs', { timeout: 15000 }, async function (this: InteractionWorld) {
  const { switchAndCloseBotTabs } = await import('./workspace.interaction.tsx');
  await switchAndCloseBotTabs();
});

Then(
  'Matato switches and closes bot tabs without offering controls to create tabs',
  { timeout: 15000 },
  async function () {
    const { checkSwitchAndCloseBotTabs } = await import('./workspace.interaction.tsx');
    await checkSwitchAndCloseBotTabs();
  },
);

When(
  'the mobile keyboard reduces the viewport',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theMobileKeyboardReducesTheViewport } = await import('./workspace.interaction.tsx');
    this.result = await theMobileKeyboardReducesTheViewport();
  },
);

Then(
  'Matato keeps bot mentions reachable while the mobile keyboard shrinks the visible viewport',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./workspace.interaction.tsx').theMobileKeyboardReducesTheViewport
    >,
  ) {
    const { checkTheMobileKeyboardReducesTheViewport } =
      await import('./workspace.interaction.tsx');
    await checkTheMobileKeyboardReducesTheViewport(this.result);
  },
);

When(
  'I enter a mention without VisualViewport',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { enterAMentionWithoutVisualViewport } = await import('./workspace.interaction.tsx');
    this.result = await enterAMentionWithoutVisualViewport();
  },
);

Then(
  'Matato offers bot mentions on narrow screens without VisualViewport',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./workspace.interaction.tsx').enterAMentionWithoutVisualViewport>,
  ) {
    const { checkEnterAMentionWithoutVisualViewport } = await import('./workspace.interaction.tsx');
    await checkEnterAMentionWithoutVisualViewport(this.result);
  },
);

When(
  'I open the current browser from a draft',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { openTheCurrentBrowserFromADraft } = await import('./workspace.interaction.tsx');
    await openTheCurrentBrowserFromADraft();
  },
);

Then(
  'Matato opens the current browser once without replacing the draft, transcript, focus, or selected conversation',
  { timeout: 15000 },
  async function () {
    const { checkOpenTheCurrentBrowserFromADraft } = await import('./workspace.interaction.tsx');
    await checkOpenTheCurrentBrowserFromADraft();
  },
);

When('I follow an ordinary chat link', { timeout: 15000 }, async function (this: InteractionWorld) {
  const { followAnOrdinaryChatLink } = await import('./workspace.interaction.tsx');
  this.result = await followAnOrdinaryChatLink();
});

Then(
  'Matato leaves chat links outside the shared browser',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./workspace.interaction.tsx').followAnOrdinaryChatLink>,
  ) {
    const { checkFollowAnOrdinaryChatLink } = await import('./workspace.interaction.tsx');
    await checkFollowAnOrdinaryChatLink(this.result);
  },
);

When(
  'the workspace discovers a background browser',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theWorkspaceDiscoversABackgroundBrowser } = await import('./workspace.interaction.tsx');
    await theWorkspaceDiscoversABackgroundBrowser();
  },
);

Then(
  'Matato shows a background browser without opening a viewer or disturbing the current draft',
  { timeout: 15000 },
  async function () {
    const { checkTheWorkspaceDiscoversABackgroundBrowser } =
      await import('./workspace.interaction.tsx');
    await checkTheWorkspaceDiscoversABackgroundBrowser();
  },
);

When(
  'I resize Browser and Details and press Escape',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { resizeBrowserAndDetailsAndPressEscape } = await import('./workspace.interaction.tsx');
    this.result = await resizeBrowserAndDetailsAndPressEscape();
  },
);

Then(
  'Matato keeps separate Browser and Details widths and returns focus on Escape',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./workspace.interaction.tsx').resizeBrowserAndDetailsAndPressEscape
    >,
  ) {
    const { checkResizeBrowserAndDetailsAndPressEscape } =
      await import('./workspace.interaction.tsx');
    await checkResizeBrowserAndDetailsAndPressEscape(this.result);
  },
);

When(
  'I expand Browser at a width of {string} pixels',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { expandBrowserAtAWidthOfVariantPixels } = await import('./workspace.interaction.tsx');
    this.result = await expandBrowserAtAWidthOfVariantPixels(variant);
  },
);

Then(
  'Browser expands and returns focus without changing Details width',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./workspace.interaction.tsx').expandBrowserAtAWidthOfVariantPixels
    >,
  ) {
    const { checkExpandBrowserAtAWidthOfVariantPixels } =
      await import('./workspace.interaction.tsx');
    await checkExpandBrowserAtAWidthOfVariantPixels(this.result);
  },
);

When(
  'I press Escape inside the shared page and then the panel',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { pressEscapeInsideTheSharedPageAndThenThePanel } =
      await import('./workspace.interaction.tsx');
    this.result = await pressEscapeInsideTheSharedPageAndThenThePanel();
  },
);

Then(
  'Matato sends Escape to the shared page without closing Browser and returns focus when Escape closes the panel',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./workspace.interaction.tsx').pressEscapeInsideTheSharedPageAndThenThePanel
    >,
  ) {
    const { checkPressEscapeInsideTheSharedPageAndThenThePanel } =
      await import('./workspace.interaction.tsx');
    await checkPressEscapeInsideTheSharedPageAndThenThePanel(this.result);
  },
);

When(
  'I close and reopen bot details with a reduced desktop viewport',
  async function (this: InteractionWorld) {
    const { toggleDetails } = await import('./workspace.interaction.tsx');
    this.result = await toggleDetails();
  },
);

Then(
  'the bot details panel and its toggle are expanded',
  async function (this: ResultOf<typeof import('./workspace.interaction.tsx').toggleDetails>) {
    const { checkToggleDetails } = await import('./workspace.interaction.tsx');
    await checkToggleDetails(this.result);
  },
);

When(
  'I switch bots by keyboard and submit a message with a selected mention',
  async function (this: InteractionWorld) {
    const { sendMention } = await import('./workspace.interaction.tsx');
    this.result = await sendMention();
  },
);

Then(
  'the new chat receives the completed message with the quoted bot name',
  async function (this: ResultOf<typeof import('./workspace.interaction.tsx').sendMention>) {
    const { checkSendMention } = await import('./workspace.interaction.tsx');
    await checkSendMention(this.result);
  },
);
