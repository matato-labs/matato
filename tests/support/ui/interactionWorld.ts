import type { DomWorld } from '../../ui/dom.steps.ts';

export interface InteractionWorld extends DomWorld {
  result: object;
}

export type { ResultOf } from '../behavior.ts';
