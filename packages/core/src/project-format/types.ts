import type {
  Annotation,
  AxisConfig,
  Breakpoint,
  ChartSpec,
  DataRow,
  EncodingChannel,
  FieldMetadata,
  SequenceSpec,
  TableSpec,
} from '@opendata-ai/openchart-core';
import type { QueryParam } from '../assistant/find-data';
import type { ChartTypeId } from '../chart-type';
import type { ColorScaleModel } from '../geography/color-scale';
import type { BundledGeographyId, GeographyMatch, GeographyRef } from '../geography/types';
import type { ColumnFormat } from '../reading/types';
import type { RecipeStep } from '../recipe/types';
import type { SupportedSpec } from '../spec-kind';
import type { ChartTheme } from '../theme/types';

/**
 * The project file at version 2: the envelope every later spec writes into,
 * with room reserved for the fields RFCs 04, 08, 10, 14, 17 and 18 add. Types
 * only. Any top-level key not named here is kept and written back unchanged,
 * so a file from a later 2.x build survives a round trip.
 */

/** Settings that have no place in the active OpenChart spec while a control is off. */
export interface RefineSettings {
  x?: { field: string; axis: AxisConfig };
  y?: { field: string; axis: AxisConfig };
  format?: { field: string; value: string };
  units?: {
    field: string;
    labelPrefix?: string;
    labelSuffix?: string;
    channelFormat?: string;
    annotations?: { index: number; note: Annotation; view?: Breakpoint }[];
    range?: Pick<NonNullable<EncodingChannel['scale']>, 'domain' | 'domainMin' | 'domainMax'>;
    tickStep?: number;
    labels?: { prefix?: string; suffix?: string; format?: string };
    endpointLabels?: { prefix?: string; suffix?: string; format?: string };
  };
  picked?: { field: string; names: string[] };
  colors?: {
    field: string;
    color?: ChartSpec['encoding']['color'];
    paint?: { fill?: string; stroke?: string };
  };
  steps?: { field: string; scale: Extract<ColorScaleModel, { mode: 'stepped' }> };
  matches?: Partial<Record<BundledGeographyId, GeographyMatch>>;
}

/** Room reserved for a later spec: any plain object, preserved verbatim, never written by this sprint. */
export type Reserved = { readonly [key: string]: unknown };

/**
 * A table column's settings while the column is hidden from the table: its `ColumnConfig` without
 * `key`, which the `project.columns` map key supplies, so a rename carries it unchanged.
 */
export type StoredTableColumn = Omit<TableSpec['columns'][number], 'key'>;

/** RFC 04's per-column data, in `project.columns[name]`. Every key is optional; unknown keys are kept. */
export interface ColumnMeta {
  [key: string]: unknown;
  /** How the column's text is read and shown. Absent: today's strict reading. */
  format?: ColumnFormat;
  /** Kept out of the prepared rows, so out of the chart and of everything published. */
  hidden?: boolean;
  /** The heading as first imported, so a replace matches a renamed column. */
  importedAs?: string;
  /** RFC 09: the settings of a column hidden from the table, restored when it is shown again. */
  tableColumn?: StoredTableColumn;
}

/**
 * How the source was read from the cells as written: whether the first row is the header, and
 * whether rows and columns are swapped. Absent means `{ headerRow: true, transposed: false }`.
 * A later "Replace data" reads the new data fresh, with both back to that default.
 */
export interface SourceReading {
  /** The first row gives the column headings; off, the headings are "Column 1" onward. */
  headerRow: boolean;
  /** Rows and columns are swapped, so the first column's values are the headings. */
  transposed: boolean;
}

/** RFC 20: what ships with a published chart or embed. Absent means `{ columns: 'chart' }`. */
export interface PublishedDataPolicy {
  /** 'chart': the columns the chart reads. Or an explicit list of prepared-row columns. */
  columns: 'chart' | string[];
  /** Columns offered by "Get the data"; absent means the button is off. */
  getTheData?: string[];
}

/**
 * Where a project's source rows came from: the OpenData query the assistant proposed and the
 * author accepted. Never holds a key.
 */
export interface DataOrigin {
  kind: 'opendata';
  /** Imported name if the credit uses a different link or the author has edited the name. */
  originalCredit?: string;
  /** The data plan's title. */
  title: string;
  /** Every `provider/dataset` the query reads, in first appearance order in the SQL. */
  datasets: string[];
  sql: string;
  params: QueryParam[];
  /** When the rows were fetched, as an ISO 8601 timestamp. */
  retrievedAt: string;
  /** The credited dataset's page on OpenData. */
  url: string;
}

/** A Studio project at format version 2. */
export interface StudioProjectV2 {
  /** Placement exceptions keyed by a named export size. */
  socialLayouts?: import('../social-layout').SocialLayout[];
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
  /** Settings a table cannot draw, kept until the next type choice. Never holds boundaries or rows. */
  tableSettings?: {
    chart?: Omit<ChartSpec, 'data' | 'fields'>;
    stack?: import('../recipe/stack').StackRecipeStep;
    axisTitles?: Record<string, string>;
    geography?: GeographyRef;
    color?: { field: string; scheme?: string; scale?: ColorScaleModel };
  };
  /** Inactive controls. Each entry goes away when the setting returns to the spec. */
  refineSettings?: RefineSettings;
  /** Field metadata of the source columns. */
  sourceFields?: Record<string, FieldMetadata>;
  /** Ordered steps from the source rows to the prepared rows. */
  recipe: RecipeStep[];
  /** Which columns and rows leave with the chart. */
  published?: PublishedDataPolicy;
  /** RFC 04 column metadata (format, hidden, the heading as imported), by column name. */
  columns?: Record<string, ColumnMeta>;
  /** RFC 04 header-row and swap state; absent means the default reading. */
  sourceReading?: SourceReading;
  /** RFC 10: the theme this chart follows and its dark mode; the snapshot is `spec.theme`. */
  theme?: ChartTheme;
  /** RFC 08: which boundaries a map draws and how its rows match them. */
  geography?: GeographyRef;
  /** RFC 14 linked source. */
  linkedSource?: Reserved;
  /** Where the source rows came from, when the assistant fetched them from OpenData. */
  dataOrigin?: DataOrigin;
  /** A timed companion to the prepared chart, saved in envelope v4. */
  sequence?: SequenceSpec;
  /** RFC 17 story steps. */
  story?: readonly Reserved[];
  /** RFC 18 named tables. */
  tables?: Reserved;
}
