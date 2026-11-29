import type { DataRow, FieldMetadata, TableSpec } from '@opendata-ai/openchart-core';
import type { ChartTypeId } from '../chart-type';
import type { ColumnFormat } from '../reading/types';
import type { RecipeStep } from '../recipe/types';
import type { SupportedSpec } from '../spec-kind';

/**
 * The project file at version 2: the envelope every later spec writes into,
 * with room reserved for the fields RFCs 04, 08, 10, 14, 17 and 18 add. Types
 * only. Any top-level key not named here is kept and written back unchanged,
 * so a file from a later 2.x build survives a round trip.
 */

/** Room reserved for a later spec: any plain object, preserved verbatim, never written by this sprint. */
export type Reserved = { readonly [key: string]: unknown };

/** RFC 04's per-column data, in `project.columns[name]`. Every key is optional; unknown keys are kept. */
export interface ColumnMeta {
  [key: string]: unknown;
  /** How the column's text is read and shown. Absent: today's strict reading. */
  format?: ColumnFormat;
  /** Kept out of the prepared rows, so out of the chart and of everything published. */
  hidden?: boolean;
  /** The heading as first imported, so a replace matches a renamed column. */
  importedAs?: string;
}

/** RFC 20: what ships with a published chart or embed. Absent means `{ columns: 'chart' }`. */
export interface PublishedDataPolicy {
  /** 'chart': the columns the chart reads. Or an explicit list of prepared-row columns. */
  columns: 'chart' | string[];
  /** Columns offered by "Get the data"; absent means the button is off. */
  getTheData?: string[];
}

/** A Studio project at format version 2. */
export interface StudioProjectV2 {
  format: 'openchart-studio';
  version: 2;
  /** APP_VERSION of the build that last wrote the file. */
  writtenBy: string;
  /** What kind of chart this is; 'custom' when the spec matches no type. */
  chartType: ChartTypeId;
  /** The visualization, an ordinary OpenChart spec over the prepared rows. */
  spec: SupportedSpec;
  /** The rows as imported, before the recipe. */
  source: DataRow[];
  /** The source column that identifies a row, if any. */
  sourceKey?: string;
  /** A table's authored columns, kept while a summary hides some of them. */
  sourceColumns?: TableSpec['columns'];
  /** Field metadata of the source columns. */
  sourceFields?: Record<string, FieldMetadata>;
  /** Ordered steps from the source rows to the prepared rows. */
  recipe: RecipeStep[];
  /** Which columns and rows leave with the chart. */
  published?: PublishedDataPolicy;
  /** RFC 04 column metadata (format, hidden, the heading as imported), by column name. */
  columns?: Record<string, ColumnMeta>;
  /** RFC 10 theme reference with snapshot. */
  theme?: Reserved;
  /** RFC 08 geography reference. */
  geography?: Reserved;
  /** RFC 14 linked source. */
  linkedSource?: Reserved;
  /** RFC 17 story steps. */
  story?: readonly Reserved[];
  /** RFC 18 named tables. */
  tables?: Reserved;
}
