// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { api } from '../../../src/ui/api.ts';
import { Webhooks } from '../../../src/ui/components/webhooks.tsx';
import { webhook } from '../../support/ui/fixtures.ts';
import { markup, renderUi } from '../../support/ui/render.tsx';

it('renders seeded webhook endpoints and controls', async () => {
  const { container } = renderUi(<Webhooks agentId={1} archived={false} />);
  const row = await screen.findByRole('article', { name: 'Travel alerts' });
  const endpoint = within(row).getByRole('textbox', {
    name: 'Endpoint for Travel alerts',
  }) as HTMLInputElement;
  expect(endpoint.value).toBe('http://localhost:3000/api/webhooks/travel-alert/events');
  expect(endpoint.readOnly).toBe(true);
  expect(within(row).getByRole('button', { name: 'Copy endpoint for Travel alerts' })).toBeTruthy();
  expect(row.closest('details')).toBeNull();
  expect(row.querySelector('details')).toBeNull();
  expect(markup(container)).toMatchSnapshot();
});

it('renders disabled webhooks for an archived bot', async () => {
  vi.mocked(api.webhooks).mockResolvedValue({ webhooks: [webhook({ enabled: false })] });
  const { container } = renderUi(<Webhooks agentId={1} archived />);
  await screen.findByRole('article', { name: 'Travel alerts' });
  expect(markup(container)).toMatchSnapshot();
});

it('renders the empty webhook guidance', async () => {
  vi.mocked(api.webhooks).mockResolvedValue({ webhooks: [] });
  const { container } = renderUi(<Webhooks agentId={1} archived={false} />);
  await screen.findByText(/No webhooks/);
  expect(markup(container)).toMatchSnapshot();
});

it('renders API failure and retry', async () => {
  vi.mocked(api.webhooks).mockRejectedValue(new Error('Could not load webhooks.'));
  const { container } = renderUi(<Webhooks agentId={1} archived={false} />);
  await screen.findByRole('alert');
  expect(markup(container)).toMatchSnapshot();
});
