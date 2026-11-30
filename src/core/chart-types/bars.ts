/** Build and fit behavior for the bars family. */

import type { ChartTypeBehavior } from './types';

/**
 * The bars family's implementations.
 * @throws {Error} When a scaffold behavior is called before implementation.
 */
export const barBehaviors: Record<
  'bar' | 'stacked-bar' | 'grouped-bar' | 'split-bars' | 'lollipop' | 'dot' | 'range',
  ChartTypeBehavior
> = {
  bar: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  'stacked-bar': {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  'grouped-bar': {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  'split-bars': {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  lollipop: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  dot: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  range: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
};
