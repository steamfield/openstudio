/** Build and fit behavior for the parts family. */

import type { ChartTypeBehavior } from './types';

/**
 * The parts family's implementations.
 * @throws {Error} When a scaffold behavior is called before implementation.
 */
export const partBehaviors: Record<'pie' | 'donut', ChartTypeBehavior> = {
  pie: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
  donut: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
};
