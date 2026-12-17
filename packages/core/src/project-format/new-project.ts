/** A new version 2 project around an authored spec, with the spec's rows as its source. */

import type { VizSpec } from '@opendata-ai/openchart-core';
import { deriveChartType } from '../chart-type';
import { ProjectFormatError } from '../errors';
import { isSupported } from '../spec-kind';
import { withAnnotationIds } from './annotation-ids';
import { checkColumnTotals } from './column-meta';
import type { StudioProjectV2 } from './types';
import { APP_VERSION } from './version';

/**
 * Starts a project from an authored spec, using its data as the source.
 * @throws ProjectFormatError when the spec is unsupported or has malformed annotation lists.
 */
export function newProject(spec: VizSpec): StudioProjectV2 {
  if (!isSupported(spec)) throw new ProjectFormatError('Choose a chart, map, or table.');
  if ('type' in spec && spec.type === 'table') checkColumnTotals(spec.columns);
  return {
    format: 'openchart-studio',
    version: 2,
    writtenBy: APP_VERSION,
    chartType: deriveChartType(spec),
    spec: withAnnotationIds(spec),
    source: spec.data,
    sourceKey:
      'type' in spec ? (spec.type === 'table' ? spec.rowKey : undefined) : spec.encoding.key?.field,
    sourceFields: spec.fields,
    sourceColumns: 'type' in spec && spec.type === 'table' ? spec.columns : undefined,
    recipe: [],
  };
}
