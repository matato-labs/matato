// @vitest-environment jsdom
import { primaryActions, compactActions } from './actions.interaction.tsx';
import { expect, it } from 'vitest';

import { staticUi } from '../../support/ui/render.tsx';

it('renders a primary action and a busy destructive action', () => {
  expect(staticUi(primaryActions())).toMatchSnapshot();
});

it('renders compact sidebar actions and a disabled navigation link', () => {
  expect(staticUi(compactActions(true))).toMatchSnapshot();
});
