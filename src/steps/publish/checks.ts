import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import type { ExportFormat } from '../../editor/state';
import type { SegmentedOption } from '../../ui';

/** What the Publish aside says about each check, and the formats it exports. Pure. */

const CHART_FORMATS: SegmentedOption<ExportFormat>[] = [
  { value: 'svg', label: 'SVG' },
  { value: 'png', label: 'PNG' },
  { value: 'csv', label: 'CSV' },
];
const TABLE_FORMATS: SegmentedOption<ExportFormat>[] = [{ value: 'csv', label: 'CSV' }];

/**
 * A check's context line: "Needs context" for an uncheckable check, else its
 * severity, then its origin and "At <width> px", joined by " · ", such as
 * "warning · author · At 768 px".
 */
export function checkContext(item: DesignDiagnostic): string {
  const lead = item.status === 'uncheckable' ? 'Needs context' : item.severity;
  return [lead, item.origin, `At ${item.viewport.width} px`].join(' · ');
}

/** The "Export format" segments: CSV alone for a table, else SVG, PNG and CSV. */
export function exportFormatOptions(isTable: boolean): SegmentedOption<ExportFormat>[] {
  return isTable ? [...TABLE_FORMATS] : [...CHART_FORMATS];
}
