import { When, Then } from '@cucumber/cucumber';
import type { ResultOf, InteractionWorld } from '../../support/ui/interactionWorld.ts';

When(
  'I render a diagram with {string} configuration',
  { timeout: 15000 },
  async function (this: InteractionWorld, variant: string) {
    const { renderADiagramWithVariantConfiguration } =
      await import('./mermaidSecurity.interaction.tsx');
    this.result = await renderADiagramWithVariantConfiguration(variant);
  },
);

Then(
  'the diagram is sanitized before staging and display',
  { timeout: 15000 },
  async function (
    this: ResultOf<
      typeof import('./mermaidSecurity.interaction.tsx').renderADiagramWithVariantConfiguration
    >,
  ) {
    const { checkRenderADiagramWithVariantConfiguration } =
      await import('./mermaidSecurity.interaction.tsx');
    await checkRenderADiagramWithVariantConfiguration(this.result);
  },
);
