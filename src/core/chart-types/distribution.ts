/** Build and fit behavior for histograms. */

import type { Encoding } from '@opendata-ai/openchart-core';
import { assertCompositionObservations, encodingRows } from '../composition';
import { chartBase, keyEncoding, requireRole, roleChannel } from './build-base';
import { chartTypeMetadata } from './metadata';
import type { ChartTypeBehavior } from './types';

/**
 * The histogram implementation.
 * @throws {CompositionError} When an assignment cannot build the chart.
 * @throws {Error} When OpenChart cannot run authored transforms.
 */
export const distributionBehaviors: Record<'histogram', ChartTypeBehavior> = {
  histogram: {
    fits: (profile) => (profile.numbers < 1 ? 'Needs one numeric column' : undefined),
    build(spec, assignment) {
      const def = chartTypeMetadata('histogram')!;
      const values = requireRole(def, spec, assignment, 'values');
      const encoding = {
        ...keyEncoding(spec),
        x: { ...roleChannel(spec, values), type: 'quantitative' },
      } satisfies Encoding;
      assertCompositionObservations('histogram', encoding, encodingRows(spec));
      return { ...chartBase(spec), mark: 'histogram', encoding };
    },
  },
};
