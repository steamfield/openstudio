import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/**
 * Lane a. The source rows as an editable grid. Ports DataEditor.tsx:14-121
 * through `grid.ts`.
 *
 * Contract:
 * - `<section aria-label="Data editor">` with the copy "Edit a value or correct a
 *   field type. Blank cells remain missing observations." as a caption.
 * - A header cell per `gridColumns` column with its name and Select "Type of
 *   <field>" over `TYPE_OPTIONS` (with icons); a type change coerces the column.
 * - Pages of 20 rows (`pageStart`); a cell per value, DraftTextField
 *   "<field>, row N" (`isMono` for numbers), arrays shown as JSON text. A commit
 *   that throws shows the message as `role="alert"` and keeps the typed text.
 * - A `line-strong` rule under the header and `line` hairlines between cells.
 * - Without rows, "No observations. Import data to start a visualization."
 * - Buttons "Previous" and "Next" around `pageLabel`, such as "21–30 of 30".
 */

/** Props for {@link DataGrid}. */
export interface DataGridProps {
  /** The source rows. */
  data: DataRow[];
  /** The source field metadata, which holds explicit types and identity roles. */
  fields?: Record<string, FieldMetadata>;
  /** Commits edited rows and metadata through `editSource`; may throw. */
  onChange(rows: DataRow[], fields?: Record<string, FieldMetadata>): void;
}

/** The source data grid. */
export function DataGrid({ data, fields, onChange }: DataGridProps): JSX.Element {
  void data;
  void fields;
  void onChange;
  return <div data-stub="DataGrid" />;
}
