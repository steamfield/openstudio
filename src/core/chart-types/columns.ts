/** Build and fit behavior for the columns family. */

import type { ChartTypeBehavior } from './types';

/**
 * The columns family's implementations.
 * @throws {Error} When a scaffold behavior is called before implementation.
 */
export const columnBehaviors: Record<
  'column' | 'stacked-column' | 'grouped-column',
  ChartTypeBehavior
> = {
  column: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  'stacked-column': {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  'grouped-column': {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
};
