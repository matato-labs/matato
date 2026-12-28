import { fireEvent, within } from '@testing-library/react';
import { expect } from 'expect';
import { Save, Trash2 } from 'lucide-react';
import { Action, ActionLink, SidebarActionsContext } from '../../../src/ui/components/actions.tsx';
import { renderUi } from '../../support/ui/mount.tsx';

export function primaryActions() {
  return (
    <>
      <Action label="Save" icon={Save} appearance="primary" />
      <Action label="Delete" icon={Trash2} appearance="danger" aria-busy />
    </>
  );
}

export function compactActions(disabled = false) {
  return (
    <SidebarActionsContext value={true}>
      <Action label="Save" icon={Save} />
      <ActionLink
        label="Settings"
        icon={Save}
        to="/settings"
        aria-disabled={disabled || undefined}
      />
    </SidebarActionsContext>
  );
}

export async function hoverAndFocusCompactSidebarActions() {
  renderUi(compactActions());
}

export async function checkHoverAndFocusCompactSidebarActions() {
  for (const action of [
    within(document.body).getByRole('button', { name: 'Save' }),
    within(document.body).getByRole('link', { name: 'Settings' }),
  ]) {
    fireEvent.mouseEnter(action);
    fireEvent.focus(action);
    expect(within(document.body).queryByRole('tooltip')).toBeNull();
    expect(action.getAttribute('title')).toBeNull();
    fireEvent.mouseLeave(action);
    fireEvent.blur(action);
  }
}
