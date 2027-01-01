import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { avatarNames } from '../../../src/shared/avatars.ts';

import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I display HTML containing unsafe markup',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { displayHTMLContainingUnsafeMarkup } = await import('./transcript.interaction.tsx');
    this.result = await displayHTMLContainingUnsafeMarkup();
  },
);

Then(
  'Matato renders safe HTML but removes executable markup and unsafe links',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./transcript.interaction.tsx').displayHTMLContainingUnsafeMarkup>,
  ) {
    const { checkDisplayHTMLContainingUnsafeMarkup } = await import('./transcript.interaction.tsx');
    await checkDisplayHTMLContainingUnsafeMarkup(this.result);
  },
);

When(
  'I display fenced HTML in a reply',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { displayFencedHTMLInAReply } = await import('./transcript.interaction.tsx');
    this.result = await displayFencedHTMLInAReply();
  },
);

Then(
  'Matato keeps HTML inside fenced code as text',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./transcript.interaction.tsx').displayFencedHTMLInAReply>,
  ) {
    const { checkDisplayFencedHTMLInAReply } = await import('./transcript.interaction.tsx');
    await checkDisplayFencedHTMLInAReply(this.result);
  },
);

When(
  'I display dated messages beside copy actions',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { displayDatedMessagesBesideCopyActions } = await import('./transcript.interaction.tsx');
    this.result = await displayDatedMessagesBesideCopyActions();
  },
);

Then(
  'Matato shows local dates after agent Copy and before user Copy',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./transcript.interaction.tsx').displayDatedMessagesBesideCopyActions
    >,
  ) {
    const { checkDisplayDatedMessagesBesideCopyActions } =
      await import('./transcript.interaction.tsx');
    await checkDisplayDatedMessagesBesideCopyActions(this.result);
  },
);

When(
  'I listen to and copy a formatted reply',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { listenToAndCopyAFormattedReply } = await import('./transcript.interaction.tsx');
    this.result = await listenToAndCopyAFormattedReply();
  },
);

Then(
  'Matato sends only the selected reply’s prose and file paths for speech and copies the original Markdown',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./transcript.interaction.tsx').listenToAndCopyAFormattedReply>,
  ) {
    const { checkListenToAndCopyAFormattedReply } = await import('./transcript.interaction.tsx');
    await checkListenToAndCopyAFormattedReply(this.result);
  },
);

When(
  'I switch replies and leave during playback',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { switchRepliesAndLeaveDuringPlayback } = await import('./transcript.interaction.tsx');
    this.result = await switchRepliesAndLeaveDuringPlayback();
  },
);

Then(
  'Matato stops previous speech and discards late audio after switching replies or leaving the session',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./transcript.interaction.tsx').switchRepliesAndLeaveDuringPlayback
    >,
  ) {
    const { checkSwitchRepliesAndLeaveDuringPlayback } =
      await import('./transcript.interaction.tsx');
    await checkSwitchRepliesAndLeaveDuringPlayback(this.result);
  },
);

When(
  'a conversation is covered during playback',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { aConversationIsCoveredDuringPlayback } = await import('./transcript.interaction.tsx');
    this.result = await aConversationIsCoveredDuringPlayback();
  },
);

Then(
  'Matato stops speech when the conversation is covered and ignores late audio',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./transcript.interaction.tsx').aConversationIsCoveredDuringPlayback
    >,
  ) {
    const { checkAConversationIsCoveredDuringPlayback } =
      await import('./transcript.interaction.tsx');
    await checkAConversationIsCoveredDuringPlayback(this.result);
  },
);

When(
  'I listen to a multi-sentence answer',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { listenToAMultisentenceAnswer } = await import('./transcript.interaction.tsx');
    await listenToAMultisentenceAnswer();
  },
);

Then(
  'Matato plays the opening sentence first and prepares only the next segment during playback',
  { timeout: 15000 },
  async function () {
    const { checkListenToAMultisentenceAnswer } = await import('./transcript.interaction.tsx');
    await checkListenToAMultisentenceAnswer();
  },
);

When(
  'I listen to a long Unicode word',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { listenToALongUnicodeWord } = await import('./transcript.interaction.tsx');
    await listenToALongUnicodeWord();
  },
);

Then(
  'Matato plays an oversized Unicode word without exceeding the speech byte limit or dropping text',
  { timeout: 15000 },
  async function () {
    const { checkListenToALongUnicodeWord } = await import('./transcript.interaction.tsx');
    await checkListenToALongUnicodeWord();
  },
);

When('prefetch fails during playback', { timeout: 15000 }, async function (this: InteractionWorld) {
  const { prefetchFailsDuringPlayback } = await import('./transcript.interaction.tsx');
  this.result = await prefetchFailsDuringPlayback();
});

Then(
  'Matato reports a failed prefetch only after the current segment ends',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./transcript.interaction.tsx').prefetchFailsDuringPlayback>,
  ) {
    const { checkPrefetchFailsDuringPlayback } = await import('./transcript.interaction.tsx');
    await checkPrefetchFailsDuringPlayback(this.result);
  },
);

When('the playing segment fails', { timeout: 15000 }, async function (this: InteractionWorld) {
  const { thePlayingSegmentFails } = await import('./transcript.interaction.tsx');
  this.result = await thePlayingSegmentFails();
});

Then(
  'Matato cancels the prefetch as soon as the current audio fails',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./transcript.interaction.tsx').thePlayingSegmentFails>,
  ) {
    const { checkThePlayingSegmentFails } = await import('./transcript.interaction.tsx');
    await checkThePlayingSegmentFails(this.result);
  },
);

When(
  'a transcript starts and finishes a turn',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { aTranscriptStartsAndFinishesATurn } = await import('./transcript.interaction.tsx');
    this.result = await aTranscriptStartsAndFinishesATurn();
  },
);

Then(
  'Matato adds accessible working text to the existing transcript log until the turn ends',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./transcript.interaction.tsx').aTranscriptStartsAndFinishesATurn>,
  ) {
    const { checkATranscriptStartsAndFinishesATurn } = await import('./transcript.interaction.tsx');
    await checkATranscriptStartsAndFinishesATurn(this.result);
  },
);

When(
  'I view the working avatar with reduced motion',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { viewTheWorkingAvatarWithReducedMotion } = await import('./transcript.interaction.tsx');
    this.result = await viewTheWorkingAvatarWithReducedMotion();
  },
);

Then(
  'Matato shows the working avatar with a reduced-motion fallback and no animation toggle',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./transcript.interaction.tsx').viewTheWorkingAvatarWithReducedMotion
    >,
  ) {
    const { checkViewTheWorkingAvatarWithReducedMotion } =
      await import('./transcript.interaction.tsx');
    await checkViewTheWorkingAvatarWithReducedMotion(this.result);
  },
);

When('I retry loading older messages after a failure', async function (this: InteractionWorld) {
  const { reloadHistory } = await import('./transcript.interaction.tsx');
  this.result = await reloadHistory();
});

Then(
  'the transcript announces loading and prevents duplicate retries',
  async function (this: ResultOf<typeof import('./transcript.interaction.tsx').reloadHistory>) {
    const { checkReloadHistory } = await import('./transcript.interaction.tsx');
    await checkReloadHistory(this.result);
  },
);

Then('all working avatars are configured to loop indefinitely', async function () {
  // A zero repeat count in the GIF loop extension means forever.
  const loop = Buffer.from('NETSCAPE2.0\x03\x01\x00\x00\x00');

  for (const [index, name] of avatarNames.entries()) {
    const gif = await readFile(`public/avatars/working/${index + 1}.gif`);
    assert.ok(gif.includes(loop), name);
  }
});
