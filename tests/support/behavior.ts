import type { BackendWorld } from '../server/api/backend.steps.ts';
import type { ChannelTestBed } from './channels/fixtures.ts';

export interface ScenarioWorld extends BackendWorld {
  resources: AsyncDisposableStack;
  channelBed: ChannelTestBed;
  result: object;
}

export type ResultOf<T extends (...args: Array<never>) => object> = {
  result: Awaited<ReturnType<T>>;
};
