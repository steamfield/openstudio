/** Build and fit behavior for the table family. */

import type { ChartTypeBehavior } from './types';

/**
 * The table family's implementations.
 * @throws {Error} When a scaffold behavior is called before implementation.
 */
export const tableBehaviors: Record<'table', ChartTypeBehavior> = {
  table: {
    fits() {
      throw new Error('not implemented');
    },
    build() {
      throw new Error('not implemented');
    },
  },
};
