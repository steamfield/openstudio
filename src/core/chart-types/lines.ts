/** Build and fit behavior for the lines family. */

import type { ChartTypeBehavior } from './types';

/**
 * The lines family's implementations.
 * @throws {Error} When a scaffold behavior is called before implementation.
 */
export const lineBehaviors: Record<'line' | 'area' | 'stacked-area', ChartTypeBehavior> = {
  line: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  area: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  'stacked-area': {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
};
