/** Build and fit behavior for line and area charts. */

import type { Encoding } from '@opendata-ai/openchart-core';
import { assertCompositionObservations, encodingRows } from '../composition';
import type { SupportedSpec } from '../spec-kind';
import {
  chartBase,
  groupChannel,
  keyEncoding,
  requireRole,
  roleChannel,
  roleField,
} from './build-base';
import { chartTypeMetadata } from './metadata';
import type { ChartTypeBehavior, ColumnAssignment, ColumnProfile } from './types';

type LineId = 'line' | 'area' | 'stacked-area';

function fits(profile: ColumnProfile, stacked: boolean): string | undefined {
  if (profile.numbers < 1) return 'Needs one numeric column';
  if (
    stacked &&
    (profile.texts < 1 || profile.texts + profile.dates < 2) &&
    (profile.numbers < 2 || profile.texts + profile.dates < 1)
  )
    return 'Needs several series';
  if (!stacked && profile.texts + profile.dates < 1 && profile.numbers < 2)
    return 'Needs a category or date column';
  return undefined;
}

function build(id: LineId, spec: SupportedSpec, assignment: ColumnAssignment): SupportedSpec {
  const def = chartTypeMetadata(id)!;
  const labels = requireRole(def, spec, assignment, 'labels');
  const values = requireRole(def, spec, assignment, 'values');
  const group =
    id === 'stacked-area'
      ? requireRole(def, spec, assignment, 'groupBy')
      : roleField(assignment, 'groupBy');
  const x = roleChannel(spec, labels);
  const { stack: _stack, ...valueChannel } = roleChannel(spec, values);
  const encoding = {
    ...keyEncoding(spec),
    x: x.type === 'temporal' ? x : { ...x, type: 'ordinal' },
    y: {
      ...valueChannel,
      type: 'quantitative',
      ...(id === 'stacked-area'
        ? { stack: 'zero' }
        : id === 'area' && group
          ? { stack: null }
          : {}),
    },
    ...(group ? { color: groupChannel(spec, requireRole(def, spec, assignment, 'groupBy')) } : {}),
  } satisfies Encoding;
  const mark = id === 'line' ? 'line' : 'area';
  assertCompositionObservations(mark, encoding, encodingRows(spec));
  return mark === 'line'
    ? { ...chartBase(spec), mark: 'line', encoding }
    : { ...chartBase(spec), mark: 'area', encoding };
}

/**
 * The line and area family implementations.
 * @throws {CompositionError} When an assignment or observations cannot build the chart.
 * @throws {Error} When OpenChart cannot run authored transforms.
 */
export const lineBehaviors: Record<LineId, ChartTypeBehavior> = {
  line: {
    fits: (profile) => fits(profile, false),
    build: (spec, assignment) => build('line', spec, assignment),
  },
  area: {
    fits: (profile) => fits(profile, false),
    build: (spec, assignment) => build('area', spec, assignment),
  },
  'stacked-area': {
    fits: (profile) => fits(profile, true),
    build: (spec, assignment) => build('stacked-area', spec, assignment),
  },
};
