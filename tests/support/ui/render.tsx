import { session } from './session.ts';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import { restoreGlobals } from './globals.ts';
import { api } from '../../../src/ui/api.ts';
import { diagnosticsApi } from '../../../src/ui/diagnosticsApi.ts';
import {
  agent,
  automation,
  configuration,
  connection,
  diagnostics,
  groups,
  models,
  secrets,
  timestamp,
  webhook,
} from './fixtures.ts';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(timestamp);
  vi.stubGlobal('fetch', () => Promise.reject(new Error('Unseeded UI API request')));
  vi.spyOn(api, 'agents').mockResolvedValue({ agents: [agent()] });
  vi.spyOn(api, 'botGroups').mockResolvedValue({ groups });
  vi.spyOn(api, 'automations').mockResolvedValue({ automations: [automation()] });
  vi.spyOn(api, 'models').mockResolvedValue({ models });
  vi.spyOn(api, 'settings').mockResolvedValue({ configuration, secrets_configured: true });
  vi.spyOn(api, 'secrets').mockResolvedValue({ secrets, configured: true });
  vi.spyOn(api, 'webhooks').mockResolvedValue({ webhooks: [webhook()] });
  vi.spyOn(api, 'connections').mockResolvedValue({ connections: [connection()] });
  vi.spyOn(api, 'createSession').mockResolvedValue({ session: session() });
  vi.spyOn(diagnosticsApi, 'diagnostics').mockResolvedValue(diagnostics);
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, 'desktop');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  restoreGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

export { renderUi, markup, staticUi } from './mount.tsx';
