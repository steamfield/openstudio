/** Build and fit behavior for the distribution family. */

import type { ChartTypeBehavior } from './types';

/**
 * The distribution family's implementations.
 * @throws {Error} When a scaffold behavior is called before implementation.
 */
export const distributionBehaviors: Record<'histogram', ChartTypeBehavior> = {
  histogram: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
};
