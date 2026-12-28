import { fireEvent, within } from '@testing-library/react';
import { expect } from 'expect';
import { ContextSidebar } from '../../../src/ui/components/contextSidebar.tsx';
import { workspace } from '../../support/ui/fixtures.ts';
import { renderUi } from '../../support/ui/mount.tsx';

export async function openBotConfirmationControlsInACompactSidebar() {
  renderUi(<ContextSidebar state={workspace()} width={320} onResize={() => {}} />);
  fireEvent.click(within(document.body).getByRole('button', { name: 'Edit bot' }));
  await within(document.body).findByRole('option', { name: 'Research' });

  const save = within(document.body).getByRole('button', { name: 'Save bot' });
  expect(within(save).getByText('Save bot').className).not.toMatch(/(^|\s)(hidden|sr-only)(\s|$)/);
  const remove = within(document.body).getByRole('button', { name: 'Delete' });
  expect(within(remove).getByText('Delete').className).not.toMatch(/(^|\s)(hidden|sr-only)(\s|$)/);
  fireEvent.click(remove);

  const confirm = within(document.body).getByRole('button', { name: 'Delete bot' });
  const cancel = within(document.body).getByRole('button', { name: 'Cancel' });
  expect(within(confirm).getByText('Delete bot').className).not.toMatch(
    /(^|\s)(hidden|sr-only)(\s|$)/,
  );
  expect(within(cancel).getByText('Cancel').className).not.toMatch(/(^|\s)(hidden|sr-only)(\s|$)/);
  fireEvent.click(cancel);
}

export async function checkOpenBotConfirmationControlsInACompactSidebar() {
  expect(within(document.body).queryByRole('button', { name: 'Delete bot' })).toBeNull();
  expect(document.activeElement).toBe(
    within(document.body).getByRole('button', { name: 'Delete' }),
  );
}
