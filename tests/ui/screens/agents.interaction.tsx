import { act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'expect';
import { mocked } from 'jest-mock';
import { api } from '../../../src/ui/api.ts';
import { App } from '../../../src/ui/App.tsx';
import { AgentForm } from '../../../src/ui/screens/agents.tsx';
import { agent, models } from '../../support/ui/fixtures.ts';
import { mocks } from '../../support/ui/interactions.ts';
import { renderUi } from '../../support/ui/mount.tsx';
import { seedSession } from '../../support/ui/socket.ts';

export async function createABotAndCorrectAFailedSave() {
  // jsdom does not implement native dialog methods.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  mocked(api.agents).mockResolvedValue({ agents: [] });
  seedSession();
  const save = mocks
    .spyOn(api, 'saveAgent')
    .mockRejectedValueOnce(new Error('Could not save bot.'));
  save.mockResolvedValueOnce({
    agent: agent({ id: 42, name: 'Orbit helper', avatar_ref: 'image:9:teal' }),
  });
  const user = userEvent.setup({ document });
  renderUi(<App />);
  await within(document.body).findByRole('heading', { name: 'Create your first bot' });

  await user.click(
    within(within(document.body).getByRole('complementary', { name: 'Sessions' })).getByRole(
      'link',
      {
        name: 'Create a bot',
      },
    ),
  );
  const modal = await within(document.body).findByRole('dialog', { name: 'Create a bot' });
  expect(
    within(document.body).getByRole('heading', { name: 'Create your first bot' }),
  ).toBeTruthy();
  expect(
    within(within(modal).getByRole('group', { name: 'Avatar · Fluffy bird' })).getAllByRole(
      'radio',
    ),
  ).toHaveLength(10);
  await user.click(within(modal).getByRole('radio', { name: 'Wizard bird' }));
  await user.click(within(modal).getByRole('radio', { name: 'Teal' }));
  await user.type(within(modal).getByRole('textbox', { name: 'Name' }), 'Orbit helper');
  await user.type(within(modal).getByRole('textbox', { name: 'Role' }), 'Tech Lead');
  await user.type(
    within(modal).getByRole('textbox', { name: 'Instructions' }),
    'Help with daily tasks.',
  );
  await user.click(within(modal).getByRole('button', { name: 'Save bot' }));
  await within(modal).findByRole('alert');
  expect((within(modal).getByRole('radio', { name: 'Teal' }) as HTMLInputElement).checked).toBe(
    true,
  );
  expect(
    (within(modal).getByRole('radio', { name: 'Wizard bird' }) as HTMLInputElement).checked,
  ).toBe(true);
  expect((within(modal).getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe(
    'Orbit helper',
  );
  await user.click(within(modal).getByRole('button', { name: 'Save bot' }));
  await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
  await within(document.body).findByRole('heading', { name: 'Berlin weekend', level: 2 });
  return { save };
}

export async function checkCreateABotAndCorrectAFailedSave({
  save,
}: Awaited<ReturnType<typeof createABotAndCorrectAFailedSave>>) {
  expect(api.createSession).toHaveBeenLastCalledWith(42);
  expect(save).toHaveBeenLastCalledWith(
    {
      name: 'Orbit helper',
      role: 'Tech Lead',
      instructions: 'Help with daily tasks.',
      avatar_ref: 'image:9:teal',
      model: null,
      thinking_level: null,
    },
    undefined,
  );
}

export async function cancelCreationFromRouteVariant(variant: string) {
  const variants = {
    '/': '/',
    '/agents/new': '/agents/new',
    '/agents/1/edit': '/agents/1/edit',
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const route = variants[variant as keyof typeof variants];

  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  // jsdom does not blur focused descendants when their background becomes inert.
  const setAttribute = HTMLElement.prototype.setAttribute;
  mocks.spyOn(HTMLElement.prototype, 'setAttribute').mockImplementation(function (
    this: HTMLElement,
    name,
    value,
  ) {
    setAttribute.call(this, name, value);
    if (name === 'inert' && this.contains(document.activeElement))
      (document.activeElement as HTMLElement).blur();
  });
  const focus = HTMLElement.prototype.focus;
  mocks.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
    this: HTMLElement,
    options,
  ) {
    if (!this.closest('[inert]')) focus.call(this, options);
  });
  if (route === '/') mocked(api.agents).mockResolvedValue({ agents: [] });
  const user = userEvent.setup({ document });
  renderUi(<App />, route);
  let opener: HTMLElement | undefined;
  if (route !== '/agents/new') {
    await within(document.body).findByRole('heading', {
      name: route === '/' ? 'Create your first bot' : 'Edit Travel planner',
    });
    opener = within(document.body)
      .getAllByRole('link', {
        name: route === '/' ? 'Create a bot' : 'New bot',
      })
      .at(-1)!;
    opener.focus();
    await user.keyboard('{Enter}');
  }
  const modal = await within(document.body).findByRole('dialog', { name: 'Create a bot' });
  const ids = Array.from(document.querySelectorAll('[id]'), (element) => element.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(document.getElementById(modal.getAttribute('aria-labelledby')!)?.textContent).toBe(
    'Create a bot',
  );
  await user.type(within(modal).getByRole('textbox', { name: 'Name' }), 'Unsaved bot');
  await user.click(within(modal).getByRole('radio', { name: 'Horned monster' }));
  await user.click(within(modal).getByRole('radio', { name: 'Blue' }));
  fireEvent(modal, new Event('cancel', { bubbles: false, cancelable: true }));
  await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
  if (opener) await waitFor(() => expect(document.activeElement).toBe(opener));
  opener = within(document.body).getAllByRole('link', { name: /^(Create a bot|New bot)$/ })[0]!;
  opener.focus();
  await user.keyboard('{Enter}');
  const reopened = await within(document.body).findByRole('dialog', { name: 'Create a bot' });
  expect((within(reopened).getByRole('radio', { name: 'Blue' }) as HTMLInputElement).checked).toBe(
    true,
  );
  expect((within(reopened).getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe(
    'Unsaved bot',
  );
  expect(
    (within(reopened).getByRole('radio', { name: 'Horned monster' }) as HTMLInputElement).checked,
  ).toBe(true);
  await user.click(within(reopened).getByRole('button', { name: /^Cancel$/ }));
  await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));
  await user.keyboard('{Enter}');
  const closing = await within(document.body).findByRole('dialog', { name: 'Create a bot' });
  await user.click(within(closing).getByRole('button', { name: 'Close bot creation' }));
  return { opener };
}

export async function checkCancelCreationFromRouteVariant({
  opener,
}: Awaited<ReturnType<typeof cancelCreationFromRouteVariant>>) {
  await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));
}

export async function pressEscapeDuringAPendingBotSave() {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  mocked(api.agents).mockResolvedValue({ agents: [] });
  let rejectSave!: (error: Error) => void;
  mocks
    .spyOn(api, 'saveAgent')
    .mockImplementation(() => new Promise((_resolve, reject) => (rejectSave = reject)));
  const user = userEvent.setup({ document });
  renderUi(<App />);
  await within(document.body).findByRole('heading', { name: 'Create your first bot' });
  const details = within(document.body).getByRole('button', {
    name: 'Bot details and automations',
  });
  expect(details.getAttribute('aria-expanded')).toBe('true');
  await user.click(within(document.body).getAllByRole('link', { name: 'Create a bot' })[0]!);
  const modal = await within(document.body).findByRole('dialog', { name: 'Create a bot' });
  await user.type(within(modal).getByRole('textbox', { name: 'Name' }), 'Pending bot');
  await user.click(within(modal).getByRole('button', { name: 'Save bot' }));
  await within(modal).findByText('Saving changes…');

  // Brave moves focus to BODY when Save disables the focused fieldset.
  document.body.setAttribute('tabindex', '-1');
  document.body.focus();
  document.body.removeAttribute('tabindex');
  expect(document.activeElement).toBe(document.body);
  fireEvent.keyDown(document.body, { key: 'Escape' });
  fireEvent(modal, new Event('cancel', { cancelable: true }));
  await user.click(within(modal).getByRole('button', { name: 'Close bot creation' }));
  expect(within(document.body).getByRole('dialog')).toBe(modal);
  expect(details.getAttribute('aria-expanded')).toBe('true');

  rejectSave(new Error('Synthetic save failure'));
  await within(modal).findByRole('alert');
  await user.click(within(modal).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
  expect(details.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(document.body, { key: 'Escape' });
  return { details };
}

export async function checkPressEscapeDuringAPendingBotSave({
  details,
}: Awaited<ReturnType<typeof pressEscapeDuringAPendingBotSave>>) {
  expect(details.getAttribute('aria-expanded')).toBe('false');
}

export async function theCatalogArrivesDuringBotCreation() {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  let loadCatalog!: (result: { agents: Array<ReturnType<typeof agent>> }) => void;
  mocked(api.agents).mockImplementation(() => new Promise((resolve) => (loadCatalog = resolve)));
  seedSession();
  const user = userEvent.setup({ document });
  renderUi(<App />);
  await within(document.body).findByText('Loading bots…');
  await user.click(within(document.body).getByRole('link', { name: 'Create a bot' }));
  const modal = await within(document.body).findByRole('dialog', { name: 'Create a bot' });
  await user.type(within(modal).getByRole('textbox', { name: 'Name' }), 'Keep this draft');

  await act(async () => loadCatalog({ agents: [agent()] }));

  expect(within(document.body).getByRole('dialog', { name: 'Create a bot' })).toBe(modal);
  expect((within(modal).getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe(
    'Keep this draft',
  );
  await user.click(within(modal).getByRole('button', { name: 'Cancel' }));
  await within(document.body).findByRole('heading', { name: 'Berlin weekend', level: 2 });
}

export async function checkTheCatalogArrivesDuringBotCreation() {
  expect(within(document.body).queryByRole('dialog')).toBeNull();
}

export async function aLateBotSaveCompletesWithTheEditorVariant(variant: string) {
  const variants = {
    closed: 'closed',
    callback: 'callback',
    reopened: 'reopened',
    edited: 'edited',
  } as const;
  if (!Object.hasOwn(variants, variant)) throw new Error('Unknown example: ' + variant);
  const scenario = variants[variant as keyof typeof variants];

  const { act } = await import('@testing-library/react');
  const { Link, Route, Routes, useLocation, useNavigate } = await import('react-router-dom');
  const saved = mocks.fn();
  let acknowledge!: (result: { agent: ReturnType<typeof agent> }) => void;
  mocks
    .spyOn(api, 'saveAgent')
    .mockImplementation(() => new Promise((resolve) => (acknowledge = resolve)));
  const key = `pi-form-draft:${JSON.stringify([location.origin, 'web', 'bot:new'])}`;
  const reopened = scenario === 'reopened' || scenario === 'edited';
  const expectedName = scenario === 'edited' ? 'Newer bot draft' : 'Committed bot';

  function Workspace() {
    const navigate = useNavigate();
    const location = useLocation();
    return (
      <>
        <output aria-label="Current route">{location.pathname}</output>
        <button onClick={() => navigate(-1)}>Browser Back</button>
        <Routes>
          <Route
            path="/workspace"
            element={
              <>
                <input aria-label="Message" defaultValue="Keep this workspace draft" />
                <Link to="/agents/new">Create a bot</Link>
              </>
            }
          />
          <Route
            path="/agents/new"
            element={
              <AgentForm
                models={models}
                modelsError=""
                reload={() => {}}
                onSaved={scenario === 'callback' ? saved : undefined}
              />
            }
          />
        </Routes>
      </>
    );
  }

  const user = userEvent.setup({ document });
  renderUi(<Workspace />, '/workspace');
  await user.click(within(document.body).getByRole('link', { name: 'Create a bot' }));
  await user.type(within(document.body).getByRole('textbox', { name: 'Name' }), 'Committed bot');
  await user.click(within(document.body).getByRole('button', { name: 'Save bot' }));
  await within(document.body).findByText('Saving changes…');
  await user.click(within(document.body).getByRole('button', { name: 'Browser Back' }));
  expect(JSON.parse(localStorage.getItem(key)!).name).toBe('Committed bot');
  if (reopened) await user.click(within(document.body).getByRole('link', { name: 'Create a bot' }));
  if (scenario === 'edited') {
    await user.clear(within(document.body).getByRole('textbox', { name: 'Name' }));
    await user.type(
      within(document.body).getByRole('textbox', { name: 'Name' }),
      'Newer bot draft',
    );
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem(key)!).name).toBe('Newer bot draft'),
    );
  }

  await act(async () => acknowledge({ agent: agent({ id: 42, name: 'Committed bot' }) }));
  return { reopened, saved, scenario, key, expectedName, user };
}

export async function checkALateBotSaveCompletesWithTheEditorVariant({
  reopened,
  saved,
  scenario,
  key,
  expectedName,
  user,
}: Awaited<ReturnType<typeof aLateBotSaveCompletesWithTheEditorVariant>>) {
  expect(within(document.body).getByLabelText('Current route').textContent).toBe(
    reopened ? '/agents/new' : '/workspace',
  );
  expect(saved).not.toHaveBeenCalled();
  if (scenario === 'edited')
    expect(JSON.parse(localStorage.getItem(key)!).name).toBe('Newer bot draft');
  else expect(localStorage.getItem(key)).toBeNull();
  if (!reopened) {
    expect(
      (within(document.body).getByRole('textbox', { name: 'Message' }) as HTMLInputElement).value,
    ).toBe('Keep this workspace draft');
    return;
  }
  const name = within(document.body).getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
  expect(name.value).toBe(expectedName);
  await user.type(name, ' continued');
  await user.click(within(document.body).getByRole('button', { name: 'Browser Back' }));
  await user.click(within(document.body).getByRole('link', { name: 'Create a bot' }));

  expect(
    (within(document.body).getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value,
  ).toBe(`${expectedName} continued`);
}
