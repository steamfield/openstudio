import type { ExportFormat } from '../../editor/state/state';
import type { SegmentedOption } from '../../ui';

/** The formats the Publish step exports, by kind of document. Pure. */

const CHART_FORMATS: SegmentedOption<ExportFormat>[] = [
  { value: 'svg', label: 'SVG' },
  { value: 'png', label: 'PNG' },
  { value: 'csv', label: 'CSV' },
];
const TABLE_FORMATS: SegmentedOption<ExportFormat>[] = [
  { value: 'png', label: 'PNG' },
  { value: 'csv', label: 'CSV' },
];

/** The "Export format" segments: PNG and CSV for a table, else SVG, PNG and CSV. */
export function exportFormatOptions(isTable: boolean): SegmentedOption<ExportFormat>[] {
  return isTable ? [...TABLE_FORMATS] : [...CHART_FORMATS];
}
