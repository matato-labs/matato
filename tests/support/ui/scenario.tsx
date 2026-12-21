import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ModuleMocker } from 'jest-mock';

import { api } from '../../../src/ui/api.ts';
import { agent, configuration, groups, models } from './fixtures.ts';
import { App } from '../../../src/ui/App.tsx';
import { BrowserPanel } from '../../../src/ui/components/browserPanel.tsx';
import { Conversation } from '../../../src/ui/screens/conversation.tsx';
import { stubGlobal } from './globals.ts';
import { openConversation, setupVoice } from './liveCall.tsx';
import { liveAudio } from './voice.ts';

export function createUi() {
  const mocks = new ModuleMocker(globalThis);
  stubGlobal('fetch', () => Promise.reject(new Error('Unseeded UI API request')));
  mocks.spyOn(api, 'agents').mockResolvedValue({ agents: [agent()] });
  mocks.spyOn(api, 'botGroups').mockResolvedValue({ groups });
  mocks.spyOn(api, 'models').mockResolvedValue({ models });
  mocks.spyOn(api, 'settings').mockResolvedValue({ configuration, secrets_configured: true });

  function mount(node: ReactNode, route = '/') {
    return render(<MemoryRouter initialEntries={[route]}>{node}</MemoryRouter>);
  }

  const screen = within(document.body);
  const click = (name: string) =>
    act(async () => fireEvent.click(screen.getByRole('button', { name })));
  return {
    api,
    configuration,
    models,
    mocks,
    screen,
    click,
    act,
    waitFor,
    fireEvent,
    user: userEvent.setup({ document }),
    editBot: () => mount(<App />, '/agents/1/edit'),
    settings: () => mount(<App />, '/settings'),
    panel: () => mount(<BrowserPanel sessionId="trip" renderHeader={(controls) => controls} />),
    conversation: () => mount(<Conversation id="trip" onMetadata={() => {}} />),
    openConversation,
    setupVoice,
    liveAudio,
    close() {
      cleanup();
      mocks.restoreAllMocks();
    },
  };
}
