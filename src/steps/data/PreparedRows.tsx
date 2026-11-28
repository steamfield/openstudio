import type { JSX } from 'react';
import type { SupportedSpec } from '../../Preview';

/**
 * Lane a. The prepared rows the chart plots, read-only. Ports PreparedTable.tsx:5-40.
 *
 * Contract: "N prepared rows. Edit Source data to change values."; a table with
 * one header per `visibleFields(spec)` column and the first 50 rows, "—" for a
 * missing value; "Showing first 50 rows. Download plotted CSV for all rows." past 50.
 */

/** Props for {@link PreparedRows}. */
export interface PreparedRowsProps {
  /** The current document's visualization, whose rows are the prepared rows. */
  spec: SupportedSpec;
}

/** The prepared rows table. */
export function PreparedRows({ spec }: PreparedRowsProps): JSX.Element {
  void spec;
  return <div data-stub="PreparedRows" />;
}
