/**
 * The chart document an embed page carries inline: the project's spec with only the shipped rows
 * and columns, its alt text and dark mode (RFC 11, "The folder").
 */
import {
  type ChromeText,
  type DarkMode,
  type GeoMapPointsLayer,
  generateAltText,
} from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { altTextOf } from './operations/alt-text';
import type { StudioProject } from './project';
import { isPlainObject } from './project-format/fields';
import { chartColumns, shippedData } from './shipped-data';
import { chartOf, isSupported, type SupportedSpec } from './spec-kind';

/** What an embed page reads. */
export interface EmbedDocument {
  format: 'openstudio-embed';
  version: 1;
  /** The runtime hash from the build manifest. */
  runtime: string;
  title: string;
  alt: string;
  spec: SupportedSpec;
  darkMode: DarkMode;
  /** The reference width the fallback image was drawn at. */
  width: number;
  getTheData: boolean;
}

/** Inputs the project does not hold. */
export interface EmbedDocumentInput {
  runtime: string;
  width: number;
}

/** The project's published columns leave out a column the spec reads. */
export class EmbedRefusedError extends Error {
  readonly column: string;
  constructor(column: string) {
    super(
      `The chart reads the ${column} column, which is not published. Publish it, or publish the columns the chart reads.`,
    );
    this.name = 'EmbedRefusedError';
    this.column = column;
  }
}

function text(value: string | ChromeText | undefined): string {
  return typeof value === 'string' ? value : (value?.text ?? '');
}

function shippedPoints(points: GeoMapPointsLayer, spec: SupportedSpec): GeoMapPointsLayer {
  const channels = [
    points.longitude,
    points.latitude,
    points.size,
    points.color,
    points.text,
    points.textPriority,
    ...[points.tooltip ?? []].flat(),
    points.time,
  ];
  const columns = new Set(channels.flatMap((channel) => (channel?.field ? [channel.field] : [])));
  const next = structuredClone(points);
  // Identity is useful in the editor, but never adds a published point column.
  for (const field of columns) if (spec.fields?.[field]?.role === 'identity') columns.delete(field);
  if (next.key?.field && !columns.has(next.key.field)) delete next.key;
  next.data = points.data.map((row) =>
    Object.fromEntries([...columns].map((field) => [field, row[field]])),
  );
  return next;
}

/**
 * Builds the embed document from the project's spec (not the preview-year spec) and shipped data.
 * @throws {EmbedRefusedError} When an explicit published column list omits a column the spec reads.
 */
export function embedDocument(project: StudioProject, input: EmbedDocumentInput): EmbedDocument {
  const shipped = shippedData(project);
  const columns = new Set(shipped.columns);
  if (Array.isArray(project.published?.columns)) {
    const missing = chartColumns(project.spec).find((field) => !columns.has(field));
    if (missing) throw new EmbedRefusedError(missing);
  }
  const spec = structuredClone(project.spec);
  spec.data = shipped.rows;
  if (spec.fields)
    spec.fields = Object.fromEntries(
      Object.entries(spec.fields).filter(([field]) => columns.has(field)),
    );
  if (!('type' in spec)) {
    if (spec.encoding.key?.field && !columns.has(spec.encoding.key.field)) delete spec.encoding.key;
  } else if (spec.type === 'table') {
    if (spec.rowKey && !columns.has(spec.rowKey)) delete spec.rowKey;
  } else {
    if (spec.encoding.key?.field && !columns.has(spec.encoding.key.field)) delete spec.encoding.key;
    if (spec.points) spec.points = shippedPoints(spec.points, project.spec);
  }
  const chart = chartOf(spec);
  const title = text(spec.chrome?.title) || text(chart?.title);
  const subtitle =
    text(spec.chrome?.subtitle) ||
    chart?.subtitle ||
    (typeof chart?.title === 'object' ? (chart.title.subtitle ?? '') : '');
  const darkMode = project.theme?.darkMode ?? 'off';
  return {
    format: 'openstudio-embed',
    version: 1,
    runtime: input.runtime,
    title,
    alt:
      altTextOf(spec) ||
      (chart ? generateAltText(chart, spec.data) : [title, subtitle].filter(Boolean).join('. ')),
    spec,
    darkMode: darkMode === 'auto' || darkMode === 'force' ? darkMode : 'off',
    width: input.width,
    getTheData: shipped.getTheData !== null,
  };
}

/**
 * Parses an embed document from the page's inline JSON.
 * @throws {Error} When the JSON is malformed, the format is wrong or the version is newer.
 */
export function readEmbedDocument(json: string): EmbedDocument {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (cause) {
    throw new Error('Malformed embed JSON.', { cause });
  }
  if (!isPlainObject(value) || value.format !== 'openstudio-embed')
    throw new Error('Wrong embed format.');
  if (value.version !== 1) throw new Error(`Unsupported embed version: ${value.version}.`);
  const { normalized } = validateSpec(value.spec);
  if (!normalized || !isSupported(normalized)) throw new Error('Invalid embed spec.');
  if (
    typeof value.runtime !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.alt !== 'string' ||
    (value.darkMode !== 'off' && value.darkMode !== 'auto' && value.darkMode !== 'force') ||
    typeof value.width !== 'number' ||
    !Number.isFinite(value.width) ||
    value.width <= 0 ||
    typeof value.getTheData !== 'boolean'
  )
    throw new Error('Invalid embed document fields.');
  return {
    format: value.format,
    version: value.version,
    runtime: value.runtime,
    title: value.title,
    alt: value.alt,
    spec: normalized,
    darkMode: value.darkMode,
    width: value.width,
    getTheData: value.getTheData,
  };
}
