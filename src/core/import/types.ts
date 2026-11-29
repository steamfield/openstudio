/** The shapes an import hands over: source cells, field types, and the imported table. Types only. */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { ColumnMeta } from '../project-format/types';

/** The types a source field can use. */
export type FieldType = 'text' | 'number' | 'date';
/** One cell as an import source hands it over: text from delimited data, typed values from Excel. */
export type Cell = string | number | boolean | Date | null;
/**
 * Imported rows, their field types, the generated identity field, and how each column was read.
 * `columns` is optional so existing callers still type-check.
 */
export interface ImportedData {
  /** The data rows, each with the identity field `key`. */
  rows: DataRow[];
  /** The type of every imported column, by heading. */
  fields: Record<string, FieldType>;
  /** The generated identity field: `_rowId`, or more underscores when a heading takes it. */
  key: string;
  /** Each column's reading format and imported heading, by heading. */
  columns?: Record<string, ColumnMeta>;
}
