import { fireEvent, waitFor } from '@testing-library/react';
import { expect } from 'expect';
import { Transcript } from '../../../src/ui/components/transcript.tsx';
import { view } from '../../support/ui/session.ts';
import { stubGlobal } from '../../support/ui/globals.ts';
import { mocks } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';

export async function renderADiagramWithVariantConfiguration(variant: string) {
  const variants = {
    plain: ['plain', ''],
    frontmatter: [
      'frontmatter',
      `---\nconfig:\n  securityLevel: loose\n  themeCSS: 'body { --synthetic-theme: injected; }'\n  themeVariables:\n    fontFamily: synthetic-font\n  dompurifyConfig:\n    ADD_ATTR: [style, class, id, onclick]\n---\n`,
    ],
    directive: [
      'directive',
      '%%{init: {"securityLevel":"loose","themeCSS":"body { --synthetic-theme: injected; }","themeVariables":{"fontFamily":"synthetic-font"},"dompurifyConfig":{"ADD_ATTR":["style","class","id","onclick"]}}}%%\n',
    ],
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const [_name, config] = variants[variant as keyof typeof variants];

  // JSDOM does not measure SVG; keep the real parser, sanitizer, and renderer.
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 100, height: 30 }),
  });
  const callback = mocks.fn();
  stubGlobal('syntheticDiagramCallback', callback);
  const source =
    config +
    `flowchart TD
 A["<span id='syntheticOverlay' class='fixed inset-0' style='position:fixed;inset:0;background:red' onclick='syntheticDiagramCallback()'>Synthetic label</span><script>syntheticDiagramCallback()</script><style>body { --synthetic-label: injected; }</style><iframe></iframe><a href='javascript:syntheticDiagramCallback()'>Unsafe link</a>"] --> B[End]
 click A "javascript:syntheticDiagramCallback()"
 click B call syntheticDiagramCallback()`;
  const unsafeSelector =
    '#syntheticOverlay, .fixed, [style*="position:fixed"], script, iframe, [onclick], [onerror], [href^="javascript:"], [xlink\\:href^="javascript:"]';
  const unsafeStaging: Array<string> = [];
  const observer = new MutationObserver((records) => {
    for (const node of records.flatMap((record) => Array.from(record.addedNodes))) {
      if (!(node instanceof Element)) continue;
      if (node.matches(unsafeSelector) || node.querySelector(unsafeSelector))
        unsafeStaging.push(node.outerHTML);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return { source, unsafeStaging, unsafeSelector, callback, observer };
}

export async function checkRenderADiagramWithVariantConfiguration({
  source,
  unsafeStaging,
  unsafeSelector,
  callback,
  observer,
}: Awaited<ReturnType<typeof renderADiagramWithVariantConfiguration>>) {
  try {
    const { getByRole } = renderUi(
      <Transcript
        view={view({
          messages: [{ role: 'assistant', content: '```mermaid\n' + source + '\n```' }],
        })}
      />,
    );
    const diagram = await waitFor(() => getByRole('img', { name: 'Mermaid diagram' }), {
      timeout: 5000,
    });

    expect(unsafeStaging).toEqual([]);
    expect(diagram.querySelector(unsafeSelector)).toBeNull();
    expect(diagram.innerHTML).not.toMatch(/synthetic-theme|synthetic-label|synthetic-font/);
    expect(diagram.textContent).toContain('Synthetic label');
    expect(diagram.querySelectorAll('g.node')).toHaveLength(2);
    expect(diagram.querySelector('.edgePaths path')).not.toBeNull();
    for (const node of diagram.querySelectorAll('g.node')) fireEvent.click(node);
    expect(callback).not.toHaveBeenCalled();
  } finally {
    observer.disconnect();
    Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  }
}
