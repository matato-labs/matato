import { act, fireEvent, render as renderComponent, waitFor } from '@testing-library/react';
import { expect } from 'expect';
import { MermaidDiagram } from '../../../src/ui/components/mermaidDiagram.tsx';
import { Transcript } from '../../../src/ui/components/transcript.tsx';
import { view } from '../../support/ui/session.ts';
import { stubGlobal } from '../../support/ui/globals.ts';
import { mockDiagram } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';

function conversation(source: string) {
  return <Transcript view={view({ messages: [{ role: 'assistant', content: source }] })} />;
}

export async function displayAndCopyAMermaidFence() {
  const { mermaidAPI, render } = await mockDiagram();

  const clipboard = { text: '' };
  stubGlobal('navigator', {
    clipboard: {
      writeText: async (text: string) => {
        clipboard.text = text;
      },
    },
  });
  const source = 'graph TD; Start-->Finish;';
  const { getByRole, getByText } = renderUi(conversation('```mermaid\n' + source + '\n```'));

  const diagram = await waitFor(() => getByRole('img', { name: 'Mermaid diagram' }));

  expect(diagram.querySelector('svg')?.textContent).toBe('Start to finish');
  expect(render).toHaveBeenCalledWith(expect.stringMatching(/^mermaid-/), source + '\n');
  expect(mermaidAPI.getSiteConfig()).toEqual(
    expect.objectContaining({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      secure: expect.arrayContaining(['securityLevel', 'themeCSS', 'themeVariables']),
    }),
  );
  fireEvent.click(getByText('Diagram source'));
  expect(getByText(source).tagName).toBe('CODE');
  fireEvent.click(getByRole('button', { name: 'Copy code' }));
  return { clipboard, source, getByText };
}

export async function checkDisplayAndCopyAMermaidFence({
  clipboard,
  source,
  getByText,
}: Awaited<ReturnType<typeof displayAndCopyAMermaidFence>>) {
  await waitFor(() => expect(clipboard.text).toBe(source + '\n'));
  expect(getByText('Copied').getAttribute('role')).toBe('status');
}

export async function mermaidRejectsTheDiagramSource() {
  const { render } = await mockDiagram();

  render.mockRejectedValue(new Error('Invalid syntax'));
  stubGlobal('navigator', { clipboard: undefined });
  const { getByText, queryByRole, getByRole } = renderUi(
    conversation('```mermaid\ninvalid diagram\n```'),
  );

  await waitFor(() =>
    expect(
      getByText('Could not render Mermaid diagram. Source is shown below.').getAttribute('role'),
    ).toBe('status'),
  );

  expect(getByText('invalid diagram').tagName).toBe('CODE');
  expect(queryByRole('img', { name: 'Mermaid diagram' })).toBeNull();
  fireEvent.click(getByRole('button', { name: 'Copy code' }));
  return { getByText };
}

export async function checkMermaidRejectsTheDiagramSource({
  getByText,
}: Awaited<ReturnType<typeof mermaidRejectsTheDiagramSource>>) {
  await waitFor(() => expect(getByText('Copy failed').getAttribute('role')).toBe('status'));
  expect(getByText('invalid diagram').tagName).toBe('CODE');
}

export async function displayOrdinaryCodeAlongsideInlineCode() {
  const { render } = await mockDiagram();

  const { getByText } = renderUi(conversation('`mermaid`\n\n```js\nconst mermaid = true;\n```'));
  return { getByText, render };
}

export async function checkDisplayOrdinaryCodeAlongsideInlineCode({
  getByText,
  render,
}: Awaited<ReturnType<typeof displayOrdinaryCodeAlongsideInlineCode>>) {
  expect(getByText('mermaid').tagName).toBe('CODE');
  expect(getByText('const mermaid = true;').tagName).toBe('CODE');
  expect(render).not.toHaveBeenCalled();
}

export async function streamedSourceChangesWhileADiagramIsRendering() {
  const { render } = await mockDiagram();

  let finishOld!: (result: { svg: string }) => void;
  render.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishOld = (result) => resolve({ ...result, diagramType: 'flowchart' });
      }),
  );
  const { rerender, getByRole } = renderComponent(
    <MermaidDiagram source="graph TD; Old-->End;">Old source</MermaidDiagram>,
  );
  await waitFor(() => expect(render).toHaveBeenCalledTimes(1));

  rerender(<MermaidDiagram source="graph TD; New-->End;">New source</MermaidDiagram>);
  await waitFor(() => getByRole('img', { name: 'Mermaid diagram' }));
  await act(async () => {
    finishOld({ svg: '<svg><text>Stale result</text></svg>' });
  });
  return { getByRole, render };
}

export async function checkStreamedSourceChangesWhileADiagramIsRendering({
  getByRole,
  render,
}: Awaited<ReturnType<typeof streamedSourceChangesWhileADiagramIsRendering>>) {
  expect(getByRole('img', { name: 'Mermaid diagram' }).textContent).toBe('Start to finish');
  expect(render).toHaveBeenCalledTimes(2);
}

export async function aDiagramUnmountsBeforeItsRendererLoads() {
  const { render } = await mockDiagram();

  const { rerender, unmount } = renderUi(conversation('```mermaid\ngraph TD; Old-->End;\n```'));
  rerender(conversation('```mermaid\ngraph TD; New-->End;\n```'));
  unmount();

  await act(async () => {});
  return { render };
}

export async function checkADiagramUnmountsBeforeItsRendererLoads({
  render,
}: Awaited<ReturnType<typeof aDiagramUnmountsBeforeItsRendererLoads>>) {
  expect(render).not.toHaveBeenCalled();
}

export async function multipleDiagramsFinishOutOfOrder() {
  const { render } = await mockDiagram();

  const pending = new Map<string, (result: { svg: string }) => void>();
  render.mockImplementation(
    (_id, source) =>
      new Promise((resolve) =>
        pending.set(source, (result) => resolve({ ...result, diagramType: 'flowchart' })),
      ),
  );
  const { container, getAllByRole, unmount } = renderUi(
    conversation(
      '```mermaid\ngraph TD; First-->End;\n```\n\n```mermaid\ngraph TD; Second-->End;\n```',
    ),
  );
  await waitFor(() => expect(pending.size).toBe(2));
  await act(async () => {
    pending.get('graph TD; Second-->End;\n')!({ svg: '<svg><text>Second result</text></svg>' });
    pending.get('graph TD; First-->End;\n')!({ svg: '<svg><text>First result</text></svg>' });
  });
  expect(getAllByRole('img', { name: 'Mermaid diagram' }).map((node) => node.textContent)).toEqual([
    'First result',
    'Second result',
  ]);

  unmount();
  const replacement = renderUi(conversation('```mermaid\ngraph TD; Unmounted-->End;\n```'));
  await waitFor(() => expect(pending.size).toBe(3));
  replacement.unmount();
  await act(async () => {
    pending.get('graph TD; Unmounted-->End;\n')!({
      svg: '<svg><text>Unmounted result</text></svg>',
    });
  });
  return { container, replacement };
}

export async function checkMultipleDiagramsFinishOutOfOrder({
  container,
  replacement,
}: Awaited<ReturnType<typeof multipleDiagramsFinishOutOfOrder>>) {
  expect(container.innerHTML).toBe('');
  expect(replacement.container.innerHTML).toBe('');
}

export async function aStreamedDiagramBecomesOrdinaryText() {
  const { render } = await mockDiagram();

  const streaming = (text: string) => (
    <Transcript
      view={view({
        status: 'working',
        partial: { blocks: { '0': { type: 'text', content: text } } },
      })}
    />
  );
  const { rerender, getByRole, getByText, queryByRole } = renderUi(
    streaming('```mermaid\ngraph TD; Start'),
  );
  await waitFor(() => getByRole('img', { name: 'Mermaid diagram' }));

  rerender(streaming('```mermaid\ngraph TD; Start-->Finish;\n```'));
  await waitFor(() =>
    expect(render).toHaveBeenLastCalledWith(expect.any(String), 'graph TD; Start-->Finish;\n'),
  );
  await waitFor(() => getByRole('img', { name: 'Mermaid diagram' }));

  rerender(streaming('Plain replacement'));
  return { getByText, queryByRole };
}

export async function checkAStreamedDiagramBecomesOrdinaryText({
  getByText,
  queryByRole,
}: Awaited<ReturnType<typeof aStreamedDiagramBecomesOrdinaryText>>) {
  expect(getByText('Plain replacement')).toBeDefined();
  expect(queryByRole('img', { name: 'Mermaid diagram' })).toBeNull();
}
