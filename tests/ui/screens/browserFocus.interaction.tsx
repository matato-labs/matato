import { act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import type { BrowserState } from '../../../src/shared/browser.ts';
import { browserApi } from '../../../src/ui/browserApi.ts';
import { Workspace } from '../../../src/ui/screens/workspace.tsx';
import { stubGlobal } from '../../support/ui/globals.ts';
import { mocks, tick, useClock } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';
import { seedSession } from '../../support/ui/socket.ts';
import { browserState, controlBrowser } from '../browserFixture.ts';

function mountDiscovery() {
  let resolve!: (state: BrowserState) => void;
  const metadata = new Promise<BrowserState>((done) => {
    resolve = done;
  });
  mocks.spyOn(browserApi, 'state').mockReturnValue(metadata);
  mocks.spyOn(browserApi, 'admission').mockResolvedValue({
    token: 'fixture',
    expiresAt: Date.now() + 30000,
  });
  seedSession();
  controlBrowser();
  const result = renderUi(<Workspace />, '/sessions/trip', '/sessions/:id');
  return { ...result, resolve };
}

export async function browserDiscoveryOpensFullscreenAtVariantPixels(variant: string) {
  const variants = {
    '899': 899,
    '900': 900,
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const width = variants[variant as keyof typeof variants];

  stubGlobal('innerWidth', width);
  const { container, resolve } = mountDiscovery();
  const user = userEvent.setup({ document });
  const draft = await within(document.body).findByRole<HTMLTextAreaElement>('textbox', {
    name: 'Message',
  });
  await act(async () => {
    draft.focus();
    fireEvent.change(draft, { target: { value: 'Keep this draft' } });
  });
  await act(async () => {
    resolve(browserState());
  });
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(document.body).getByRole('button', { name: 'Hide browser' }),
    ),
  );
  expect(container.querySelector('main')?.getAttribute('aria-hidden')).toBe('true');
  await user.keyboard('x');
  return { draft };
}

export async function checkBrowserDiscoveryOpensFullscreenAtVariantPixels({
  draft,
}: Awaited<ReturnType<typeof browserDiscoveryOpensFullscreenAtVariantPixels>>) {
  expect(draft.value).toBe('Keep this draft');
}

export async function theAppReturnsFromTheBackgroundDuringDiscovery() {
  useClock({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  const hidden = mocks.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const { resolve } = mountDiscovery();
  await within(document.body).findByRole('textbox', { name: 'Message' });
  hidden.mockReturnValue(true);
  await act(async () => {
    resolve(browserState());
  });
  expect(
    within(document.body)
      .getByRole('button', { name: 'Open browser' })
      .getAttribute('aria-expanded'),
  ).toBe('false');
  hidden.mockReturnValue(false);
  await act(async () => {
    tick(2000);
  });
}

export async function checkTheAppReturnsFromTheBackgroundDuringDiscovery() {
  expect(within(document.body).getByRole('button', { name: 'Hide browser' })).toBeTruthy();
}
