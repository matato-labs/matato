import type { BackendWorld } from '../server/api/backend.steps.ts';
import type { ChannelTestBed } from './channels/fixtures.ts';

export interface ScenarioWorld extends BackendWorld {
  resources: AsyncDisposableStack;
  channelBed: ChannelTestBed;
  result: unknown;
}
export type ResultOf<T extends (...args: never[]) => unknown> = { result: Awaited<ReturnType<T>> };
