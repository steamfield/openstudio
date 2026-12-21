import {
  type ChartSpec,
  type GeoMapSpec,
  isChartSpec,
  type TableSpec,
  type VizSpec,
} from '@opendata-ai/openchart-core';
import type { ValidationResult } from '@opendata-ai/openchart-engine';

/** Which kind of document a spec is: a chart, a table or a map. Pure. */

/** A visualization the editor supports: a chart, a table or a map. */
export type SupportedSpec = ChartSpec | Extract<VizSpec, { type: 'table' | 'map' }>;

/** Whether `spec` is a chart, a table or a map, which the editor supports. */
export function isSupported(spec: VizSpec): spec is SupportedSpec {
  return !('type' in spec) ? 'mark' in spec : spec.type === 'table' || spec.type === 'map';
}

/**
 * Studio edits the authored channels, including omitted types that OpenChart infers at draw
 * time. Only unwrap the rows. Compiling here would also expand marks and apply defaults.
 */
export function supportedSpec(result: ValidationResult): SupportedSpec | null {
  if (!result.valid) return null;
  const { spec } = result;
  if (spec.type === 'table' || spec.type === 'map') return spec;
  if (!isChartSpec(spec)) return null;
  const { data } = spec;
  return (Array.isArray(data) ? spec : { ...spec, data: data.values }) as ChartSpec;
}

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
