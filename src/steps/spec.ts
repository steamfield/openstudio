import type { ChartSpec, GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../Preview';

/** Which kind of document a spec is: a chart, a table or a map. Pure. */

/** The chart behind `spec`, or null for a table or a map. */
export function chartOf(spec: SupportedSpec): ChartSpec | null {
  return 'type' in spec ? null : spec;
}

/** The table behind `spec`, or null for a chart or a map. */
export function tableOf(spec: SupportedSpec): TableSpec | null {
  return 'type' in spec && spec.type === 'table' ? spec : null;
}

/** The map behind `spec`, or null for a chart or a table. */
export function mapOf(spec: SupportedSpec): GeoMapSpec | null {
  return 'type' in spec && spec.type === 'map' ? spec : null;
}
