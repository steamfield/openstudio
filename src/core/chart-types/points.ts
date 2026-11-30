/** Build and fit behavior for the points family. */

import type { ChartTypeBehavior } from './types';

/**
 * The points family's implementations.
 * @throws {Error} When a scaffold behavior is called before implementation.
 */
export const pointBehaviors: Record<'point', ChartTypeBehavior> = {
  point: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
};
