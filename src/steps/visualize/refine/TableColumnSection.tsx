import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/**
 * Lane d. One table column's Section, titled by its label (or key) with meta
 * "Column". Ports TableMapControls.tsx:63-150.
 *
 * Contract, in order: DraftTextField "Column heading"; Select "Mobile priority"
 * (`columnPriority`); Checkbox "Allow sorting"; for numeric columns
 * NumberFormatSelect "Number format" and Select "Cell visualization"
 * (`withCellVisualization`); Button "Move column earlier" (`moveColumnEarlier`),
 * disabled on the first column.
 */

/** Props for {@link TableColumnSection}. */
export interface TableColumnSectionProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
  /** Commits the edited table. */
  onChange(spec: TableSpec): void;
}

/** The section for one column. */
export function TableColumnSection({
  spec,
  index,
  onChange,
}: TableColumnSectionProps): JSX.Element {
  void spec;
  void onChange;
  return <div data-stub="TableColumnSection" data-index={index} />;
}
