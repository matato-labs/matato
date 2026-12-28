import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../support/ui/interactionWorld.ts';

When(
  'the socket delivers consecutive partial and completed messages',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { theSocketDeliversConsecutivePartialAndCompletedMessages } =
      await import('./sessionSync.interaction.tsx');
    this.result = await theSocketDeliversConsecutivePartialAndCompletedMessages();
  },
);

Then(
  'Matato applies consecutive partial and completed messages once without fetching a snapshot',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./sessionSync.interaction.tsx').theSocketDeliversConsecutivePartialAndCompletedMessages
    >,
  ) {
    const { checkTheSocketDeliversConsecutivePartialAndCompletedMessages } =
      await import('./sessionSync.interaction.tsx');
    await checkTheSocketDeliversConsecutivePartialAndCompletedMessages(this.result);
  },
);

When(
  'sequence gaps arrive before a fresh baseline',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { sequenceGapsArriveBeforeAFreshBaseline } =
      await import('./sessionSync.interaction.tsx');
    this.result = await sequenceGapsArriveBeforeAFreshBaseline();
  },
);

Then(
  'Matato coalesces sequence gaps and resync requests until a sufficiently new baseline arrives',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./sessionSync.interaction.tsx').sequenceGapsArriveBeforeAFreshBaseline
    >,
  ) {
    const { checkSequenceGapsArriveBeforeAFreshBaseline } =
      await import('./sessionSync.interaction.tsx');
    await checkSequenceGapsArriveBeforeAFreshBaseline(this.result);
  },
);

When(
  'a session reconnects and receives stale history',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { aSessionReconnectsAndReceivesStaleHistory } =
      await import('./sessionSync.interaction.tsx');
    this.result = await aSessionReconnectsAndReceivesStaleHistory();
  },
);

Then(
  'Matato fences old sockets after reconnect and rejects overlapping or stale history before a valid retry',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./sessionSync.interaction.tsx').aSessionReconnectsAndReceivesStaleHistory
    >,
  ) {
    const { checkASessionReconnectsAndReceivesStaleHistory } =
      await import('./sessionSync.interaction.tsx');
    await checkASessionReconnectsAndReceivesStaleHistory(this.result);
  },
);
