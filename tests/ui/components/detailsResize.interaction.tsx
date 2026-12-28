import { act, fireEvent, within } from '@testing-library/react';
import { expect } from 'expect';
import { useState } from 'react';
import { DetailsResize } from '../../../src/ui/components/detailsResize.tsx';
import { stubGlobal } from '../../support/ui/globals.ts';
import { renderUi } from '../../support/ui/mount.tsx';

function BrowserResize() {
  const [width, setWidth] = useState(600);
  return <DetailsResize variant="browser" width={width} onResize={setWidth} />;
}

export async function resizeBrowserByKeyboardAndShrinkTheViewport() {
  stubGlobal('innerWidth', 1600);
  renderUi(<BrowserResize />);
  const separator = within(document.body).getByRole('separator', { name: 'Resize browser' });
  expect(separator.getAttribute('aria-controls')).toBe('browser-panel');
  fireEvent.keyDown(separator, { key: 'End' });
  expect(separator.getAttribute('aria-valuenow')).toBe('1128');
  fireEvent.keyDown(separator, { key: 'Home' });
  expect(separator.getAttribute('aria-valuenow')).toBe('320');
  fireEvent.keyDown(separator, { key: 'ArrowLeft' });
  expect(separator.getAttribute('aria-valuenow')).toBe('336');
  fireEvent.keyDown(separator, { key: 'ArrowRight' });
  expect(separator.getAttribute('aria-valuenow')).toBe('320');
  fireEvent.keyDown(separator, { key: 'End' });

  stubGlobal('innerWidth', 1000);
  act(() => window.dispatchEvent(new Event('resize')));
  return { separator };
}

export async function checkResizeBrowserByKeyboardAndShrinkTheViewport({
  separator,
}: Awaited<ReturnType<typeof resizeBrowserByKeyboardAndShrinkTheViewport>>) {
  expect(separator.getAttribute('aria-valuenow')).toBe('528');
  expect(separator.getAttribute('aria-valuemax')).toBe('528');
}
