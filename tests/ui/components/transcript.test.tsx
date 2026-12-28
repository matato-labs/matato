// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { Transcript } from '../../../src/ui/components/transcript.tsx';
import { populatedView, view } from '../../support/ui/session.ts';
import { renderUi, staticUi } from '../../support/ui/render.tsx';

it('renders the ready empty transcript', () => {
  expect(staticUi(<Transcript view={view()} />)).toMatchSnapshot();
});

it('renders user messages, markdown replies, images and code blocks', () => {
  const current = populatedView();
  current.messages[0] = {
    role: 'user',
    content: [
      {
        type: 'text',
        text: 'Plan a weekend in [Berlin](https://example.com/berlin) with `train` travel.\n\n> Read the [rail guide](https://example.com/rail) with `quoted code`.\n\n```sh\necho itinerary\n```',
      },
      { type: 'image', data: 'dHJpcA==', mimeType: 'image/png' },
    ],
  };
  current.messages.push({ role: 'assistant', content: '\n\n```sh\necho Berlin\n```' });
  expect(staticUi(<Transcript view={current} />)).toMatchSnapshot();

  const { getByRole, getByText } = renderUi(<Transcript view={current} />);
  const link = getByRole('link', { name: 'Berlin' });
  const article = link.closest('article');
  const markdown = article?.firstElementChild;

  expect(link.getAttribute('href')).toBe('https://example.com/berlin');
  expect(article?.classList.contains('bg-primary')).toBe(true);
  expect(article?.classList.contains('[&_a]:text-inherit!')).toBe(true);
  expect(markdown?.classList.contains('[&_a]:underline')).toBe(true);
  expect(markdown?.classList.contains('[&_code]:text-base-content')).toBe(true);
  expect(markdown?.classList.contains('[&_:not(pre)>code]:bg-base-200')).toBe(true);
  expect(markdown?.classList.contains('[&_pre]:bg-base-200')).toBe(true);
  expect(getByRole('link', { name: 'rail guide' }).closest('blockquote')).not.toBeNull();
  expect(getByText('quoted code').closest('blockquote')).not.toBeNull();
  expect(getByText('train').tagName).toBe('CODE');
  expect(getByText('echo itinerary').closest('pre')).not.toBeNull();
});

it('renders active thinking without exposing tool traces as replies', () => {
  const current = view({
    status: 'working',
    messages: [{ role: 'user', content: 'Check travel alerts.' }],
    partial: {
      blocks: {
        '0': { type: 'thinking', content: 'Checking current travel alerts.' },
        '1': { type: 'text', content: 'Unfinished reply' },
      },
    },
  });
  expect(staticUi(<Transcript view={current} avatarRef="image:9:rose" />)).toMatchSnapshot();
});

it('renders errors and retries older history with an accessible loading action', () => {
  const current = view({
    status: 'failed',
    error: 'The provider is unavailable.',
    messages: [
      { role: 'user', content: 'Check travel alerts.' },
      { role: 'assistant', stopReason: 'error', errorMessage: 'Request timed out.' },
    ],
  });
  const loadOlder = vi.fn(async () => {});
  const transcript = (
    <Transcript
      view={current}
      start={50}
      loadOlder={loadOlder}
      historyError="Could not load older messages."
    />
  );
  expect(staticUi(transcript)).toMatchSnapshot();

  const { rerender } = renderUi(transcript);
  expect(within(screen.getByRole('log')).getByText('Request timed out.')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Load older messages' }));
  expect(loadOlder).toHaveBeenCalledTimes(1);

  rerender(<Transcript view={current} start={50} loadOlder={loadOlder} loadingOlder />);
  const loading = screen.getByRole('button', { name: 'Loading older messages…' });
  expect(loading.hasAttribute('disabled')).toBe(true);
  expect(screen.getAllByRole('status').map((status) => status.textContent)).toContain(
    'Loading older messages…',
  );
  fireEvent.click(loading);
  expect(loadOlder).toHaveBeenCalledTimes(1);
});
