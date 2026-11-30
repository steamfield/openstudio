/** Build and fit behavior for pie and donut charts. */

import type { Encoding } from '@opendata-ai/openchart-core';
import { assertCompositionObservations, encodingRows } from '../composition';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { chartBase, keyEncoding, requireRole, roleChannel } from './build-base';
import { chartTypeMetadata } from './metadata';
import type { ChartTypeBehavior, ColumnAssignment, ColumnProfile } from './types';

type PartId = 'pie' | 'donut';

function fits(profile: ColumnProfile): string | undefined {
  if (profile.numbers < 1) return 'Needs one numeric column';
  if (profile.texts < 1) return 'Needs a category column';
  return undefined;
}

function build(id: PartId, spec: SupportedSpec, assignment: ColumnAssignment): SupportedSpec {
  const def = chartTypeMetadata(id)!;
  const labels = requireRole(def, spec, assignment, 'labels');
  const values = requireRole(def, spec, assignment, 'values');
  const facet = chartOf(spec)?.encoding.facet;
  const encoding = {
    ...keyEncoding(spec),
    color: roleChannel(spec, labels),
    theta: { ...roleChannel(spec, values), type: 'quantitative' },
    ...(facet ? { facet } : {}),
  } satisfies Encoding;
  const mark: 'arc' | { type: 'arc'; innerRadius: number } =
    id === 'pie' ? 'arc' : { type: 'arc', innerRadius: 0.6 };
  assertCompositionObservations('arc', encoding, encodingRows(spec));
  return { ...chartBase(spec), mark, encoding };
}

/**
 * The pie and donut family implementations.
 * @throws {CompositionError} When an assignment or observations cannot build the chart.
 * @throws {Error} When OpenChart cannot run authored transforms.
 */
export const partBehaviors: Record<PartId, ChartTypeBehavior> = {
  pie: { fits, build: (spec, assignment) => build('pie', spec, assignment) },
  donut: { fits, build: (spec, assignment) => build('donut', spec, assignment) },
};
