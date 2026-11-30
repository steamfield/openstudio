/** Build and fit behavior for scatter plots. */

import type { Encoding } from '@opendata-ai/openchart-core';
import { assertCompositionObservations, encodingRows } from '../composition';
import { chartBase, keyEncoding, requireRole, roleChannel, roleField } from './build-base';
import { chartTypeMetadata } from './metadata';
import type { ChartTypeBehavior } from './types';

/**
 * The scatter plot implementation.
 * @throws {CompositionError} When an assignment cannot build the chart.
 * @throws {Error} When OpenChart cannot run authored transforms.
 */
export const pointBehaviors: Record<'point', ChartTypeBehavior> = {
  point: {
    fits(profile) {
      if (profile.numbers < 1) return 'Needs one numeric column';
      if (profile.numbers < 2) return 'Needs two numeric columns';
      return undefined;
    },
    build(spec, assignment) {
      const def = chartTypeMetadata('point')!;
      const x = requireRole(def, spec, assignment, 'x');
      const y = requireRole(def, spec, assignment, 'y');
      const size = roleField(assignment, 'size');
      const group = roleField(assignment, 'groupBy');
      const encoding = {
        ...keyEncoding(spec),
        x: { ...roleChannel(spec, x), type: 'quantitative' },
        y: { ...roleChannel(spec, y), type: 'quantitative' },
        ...(size
          ? {
              size: {
                ...roleChannel(spec, requireRole(def, spec, assignment, 'size')),
                type: 'quantitative',
              },
            }
          : {}),
        ...(group
          ? { color: roleChannel(spec, requireRole(def, spec, assignment, 'groupBy')) }
          : {}),
      } satisfies Encoding;
      assertCompositionObservations('point', encoding, encodingRows(spec));
      return { ...chartBase(spec), mark: 'point', encoding };
    },
  },
};
