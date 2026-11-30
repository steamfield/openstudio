/** Builds vertical column chart types. */

import type { ChartSpec, Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import { assertCompositionObservations, encodingRows } from '../composition';
import type { SupportedSpec } from '../spec-kind';
import { chartBase, groupChannel, keyEncoding, requireRole, roleChannel } from './build-base';
import { chartTypeMetadata } from './metadata';
import type { ChartTypeBehavior, ColumnAssignment, ColumnProfile } from './types';

type ColumnId = 'column' | 'stacked-column' | 'grouped-column';

function fitReason(profile: ColumnProfile, id: ColumnId): string | undefined {
  if (profile.numbers < 1) return 'Needs one numeric column';
  if (id === 'column' && profile.texts + profile.dates < 1)
    return 'Needs a category or date column';
  if (
    id !== 'column' &&
    (profile.texts < 1 || profile.texts + profile.dates < 2) &&
    (profile.numbers < 2 || profile.texts + profile.dates < 1)
  )
    return 'Needs several series';
  return undefined;
}

function buildColumn(
  spec: SupportedSpec,
  assignment: ColumnAssignment,
  id: ColumnId,
): SupportedSpec {
  const def = chartTypeMetadata(id)!;
  const labels = requireRole(def, spec, assignment, 'labels');
  const values = requireRole(def, spec, assignment, 'values');
  const { stack: _stack, ...valueChannel } = roleChannel(spec, values);
  const encoding: Encoding & { x: EncodingChannel; y: EncodingChannel } = {
    ...keyEncoding(spec),
    x: roleChannel(spec, labels),
    y: { ...valueChannel, type: 'quantitative' },
  };
  if (id !== 'column') {
    const group = requireRole(def, spec, assignment, 'groupBy');
    encoding.color = groupChannel(spec, group);
    encoding.y = { ...encoding.y!, stack: id === 'stacked-column' ? 'zero' : null };
  }
  assertCompositionObservations('bar', encoding, encodingRows(spec));
  const chart: ChartSpec = { ...chartBase(spec), mark: 'bar', encoding };
  return chart;
}

/** Behaviors for the three column chart types.
 * @throws {CompositionError} When an assignment cannot represent the observations.
 * @throws {Error} When OpenChart cannot run authored transforms.
 */
export const columnBehaviors: Record<ColumnId, ChartTypeBehavior> = {
  column: {
    fits: (profile) => fitReason(profile, 'column'),
    build: (spec, assignment) => buildColumn(spec, assignment, 'column'),
  },
  'stacked-column': {
    fits: (profile) => fitReason(profile, 'stacked-column'),
    build: (spec, assignment) => buildColumn(spec, assignment, 'stacked-column'),
  },
  'grouped-column': {
    fits: (profile) => fitReason(profile, 'grouped-column'),
    build: (spec, assignment) => buildColumn(spec, assignment, 'grouped-column'),
  },
};
