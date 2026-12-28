import { install } from '@sinonjs/fake-timers';
import { ModuleMocker } from 'jest-mock';
import { diagnosticsApi } from '../../../src/ui/diagnosticsApi.ts';
import type { DomWorld } from '../../ui/dom.steps.ts';
import { session } from './session.ts';
import { automation, connection, diagnostics, secrets, webhook } from './fixtures.ts';

export const mocks = new ModuleMocker(globalThis);
let clock: ReturnType<typeof install> | undefined;
export function restoreClock() {
  clock?.uninstall();
  clock = undefined;
}
export function useClock(options?: Parameters<typeof install>[0]) {
  restoreClock();
  clock = install({
    now: Date.now(),
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    ...options,
  });
}
export function tick(ms: number) {
  clock!.tick(ms);
}
export async function tickAsync(ms: number) {
  await clock!.tickAsync(ms);
}

export function setupInteractions({ ui, cleanup }: DomWorld) {
  cleanup.defer(() => {
    mocks.restoreAllMocks();
    restoreClock();
    Reflect.deleteProperty(window, 'desktop');
  });
  mocks.spyOn(ui.api, 'automations').mockResolvedValue({ automations: [automation()] });
  mocks.spyOn(ui.api, 'secrets').mockResolvedValue({ secrets, configured: true });
  mocks.spyOn(ui.api, 'webhooks').mockResolvedValue({ webhooks: [webhook()] });
  mocks.spyOn(ui.api, 'connections').mockResolvedValue({ connections: [connection()] });
  mocks.spyOn(ui.api, 'createSession').mockResolvedValue({ session: session() });
  mocks.spyOn(diagnosticsApi, 'diagnostics').mockResolvedValue(diagnostics);
}

export async function mockDiagram() {
  const { default: mermaid } = await import('mermaid');
  const initialize = mocks.spyOn(mermaid, 'initialize');
  const render = mocks.spyOn(mermaid, 'render').mockResolvedValue({
    svg: '<svg><text>Start to finish</text></svg>',
    diagramType: 'flowchart',
  });
  return { initialize, render };
}
