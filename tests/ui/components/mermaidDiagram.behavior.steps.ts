import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I display and copy a Mermaid fence',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { displayAndCopyAMermaidFence } = await import('./mermaidDiagram.interaction.tsx');
    this.result = await displayAndCopyAMermaidFence();
  },
);

Then(
  'Matato renders Mermaid fences lazily with strict security and keeps copyable source',
  { timeout: 15000 },
  async function (
    this: ResultOf<typeof import('./mermaidDiagram.interaction.tsx').displayAndCopyAMermaidFence>,
  ) {
    const { checkDisplayAndCopyAMermaidFence } = await import('./mermaidDiagram.interaction.tsx');
    await checkDisplayAndCopyAMermaidFence(this.result);
  },
);

When(
  'Mermaid rejects the diagram source',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { mermaidRejectsTheDiagramSource } = await import('./mermaidDiagram.interaction.tsx');
    this.result = await mermaidRejectsTheDiagramSource();
  },
);

Then(
  'Matato keeps invalid diagram source visible and reports the failure',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./mermaidDiagram.interaction.tsx').mermaidRejectsTheDiagramSource
    >,
  ) {
    const { checkMermaidRejectsTheDiagramSource } =
      await import('./mermaidDiagram.interaction.tsx');
    await checkMermaidRejectsTheDiagramSource(this.result);
  },
);

When(
  'I display ordinary code alongside inline code',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { displayOrdinaryCodeAlongsideInlineCode } =
      await import('./mermaidDiagram.interaction.tsx');
    this.result = await displayOrdinaryCodeAlongsideInlineCode();
  },
);

Then(
  'Matato does not render ordinary fences or inline code as diagrams',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./mermaidDiagram.interaction.tsx').displayOrdinaryCodeAlongsideInlineCode
    >,
  ) {
    const { checkDisplayOrdinaryCodeAlongsideInlineCode } =
      await import('./mermaidDiagram.interaction.tsx');
    await checkDisplayOrdinaryCodeAlongsideInlineCode(this.result);
  },
);

When(
  'streamed source changes while a diagram is rendering',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { streamedSourceChangesWhileADiagramIsRendering } =
      await import('./mermaidDiagram.interaction.tsx');
    this.result = await streamedSourceChangesWhileADiagramIsRendering();
  },
);

Then(
  'Matato ignores stale diagram results when streamed source changes',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./mermaidDiagram.interaction.tsx').streamedSourceChangesWhileADiagramIsRendering
    >,
  ) {
    const { checkStreamedSourceChangesWhileADiagramIsRendering } =
      await import('./mermaidDiagram.interaction.tsx');
    await checkStreamedSourceChangesWhileADiagramIsRendering(this.result);
  },
);

When(
  'a diagram unmounts before its renderer loads',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { aDiagramUnmountsBeforeItsRendererLoads } =
      await import('./mermaidDiagram.interaction.tsx');
    this.result = await aDiagramUnmountsBeforeItsRendererLoads();
  },
);

Then(
  'Matato skips diagram work cancelled before the renderer becomes ready',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./mermaidDiagram.interaction.tsx').aDiagramUnmountsBeforeItsRendererLoads
    >,
  ) {
    const { checkADiagramUnmountsBeforeItsRendererLoads } =
      await import('./mermaidDiagram.interaction.tsx');
    await checkADiagramUnmountsBeforeItsRendererLoads(this.result);
  },
);

When(
  'multiple diagrams finish out of order',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { multipleDiagramsFinishOutOfOrder } = await import('./mermaidDiagram.interaction.tsx');
    this.result = await multipleDiagramsFinishOutOfOrder();
  },
);

Then(
  'Matato keeps simultaneous diagrams separate and ignores completion after unmount',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./mermaidDiagram.interaction.tsx').multipleDiagramsFinishOutOfOrder
    >,
  ) {
    const { checkMultipleDiagramsFinishOutOfOrder } =
      await import('./mermaidDiagram.interaction.tsx');
    await checkMultipleDiagramsFinishOutOfOrder(this.result);
  },
);

When(
  'a streamed diagram becomes ordinary text',
  { timeout: 15000 },
  async function (this: InteractionWorld) {
    const { aStreamedDiagramBecomesOrdinaryText } =
      await import('./mermaidDiagram.interaction.tsx');
    this.result = await aStreamedDiagramBecomesOrdinaryText();
  },
);

Then(
  'Matato routes streamed partial fences to diagrams and returns to plain text when replaced',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./mermaidDiagram.interaction.tsx').aStreamedDiagramBecomesOrdinaryText
    >,
  ) {
    const { checkAStreamedDiagramBecomesOrdinaryText } =
      await import('./mermaidDiagram.interaction.tsx');
    await checkAStreamedDiagramBecomesOrdinaryText(this.result);
  },
);
