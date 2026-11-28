import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import type { ExportFormat } from '../../editor/state';
import type { SegmentedOption } from '../../ui';

/** Lane f. What the Publish aside says about each check, and the formats it exports. Pure. */

/**
 * A check's context line: "Needs context" for an uncheckable check, else its
 * severity, then its origin and "At <width> px", joined by " · ", such as
 * "warning · author · At 768 px".
 */
export function checkContext(item: DesignDiagnostic): string {
  void item;
  throw new Error('not implemented');
}

/** The "Export format" segments: CSV alone for a table, else SVG, PNG and CSV. */
export function exportFormatOptions(isTable: boolean): SegmentedOption<ExportFormat>[] {
  void isTable;
  throw new Error('not implemented');
}
