/**
 * The chart document an embed page carries inline: the project's spec with only the shipped rows
 * and columns, its alt text and dark mode (RFC 11, "The folder").
 */
import {
  type ChromeText,
  type DarkMode,
  type GeoMapPointsLayer,
  type GeoMapSpec,
  generateAltText,
} from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { altTextOf } from './operations/alt-text';
import type { StudioProject } from './project';
import { isPlainObject } from './project-format/fields';
import { chartColumns, type ShippedData, shippedData } from './shipped-data';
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

function shippedPoints(
  points: GeoMapPointsLayer,
  spec: GeoMapSpec,
  published: StudioProject['published'],
): GeoMapPointsLayer {
  const key = points.key?.field;
  const withheld =
    key !== undefined && Array.isArray(published?.columns) && !published.columns.includes(key);
  if (
    withheld &&
    (points.text ||
      points.time ||
      spec.callouts?.some(({ anchor }) => anchor.kind === 'point') ||
      spec.geo.insets?.some(({ pointIds }) => pointIds?.length))
  )
    throw new EmbedRefusedError(key);
  const channels = [
    points.longitude,
    points.latitude,
    points.size,
    points.color,
    points.text,
    points.textPriority,
    ...[points.tooltip ?? []].flat(),
    points.time,
    points.key,
  ];
  const columns = new Set(channels.flatMap((channel) => (channel?.field ? [channel.field] : [])));
  const next = structuredClone(points);
  if (withheld) {
    columns.delete(key);
    delete next.key;
  }
  next.data = points.data.map((row) =>
    Object.fromEntries([...columns].map((field) => [field, row[field]])),
  );
  return next;
}

function shippedSpec(project: StudioProject, shipped: ShippedData): SupportedSpec {
  const columns = new Set(shipped.columns);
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
    if (spec.points) spec.points = shippedPoints(spec.points, spec, project.published);
  }
  return spec;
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
  const spec = shippedSpec(project, shipped);
  const chart = chartOf(spec);
  const title = text(spec.chrome?.title) || text(chart?.title);
  const subtitle = text(spec.chrome?.subtitle);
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
  if (!isPlainObject(value) || value.format !== 'openstudio-embed') {
    const received = isPlainObject(value) ? value.format : value;
    throw new Error(
      `Wrong embed format: expected "openstudio-embed", received ${JSON.stringify(received) ?? 'undefined'}.`,
    );
  }
  if (value.version !== 1) throw new Error(`Unsupported embed version: ${value.version}.`);
  const { normalized, errors } = validateSpec(value.spec);
  if (errors[0]) throw new Error(`Invalid embed spec at "${errors[0].path}": ${errors[0].message}`);
  if (!normalized || !isSupported(normalized))
    throw new Error('Invalid embed spec: expected a chart, table or map.');
  if (typeof value.runtime !== 'string')
    throw new Error('Invalid embed field "runtime": expected a string.');
  if (typeof value.title !== 'string')
    throw new Error('Invalid embed field "title": expected a string.');
  if (typeof value.alt !== 'string')
    throw new Error('Invalid embed field "alt": expected a string.');
  if (value.darkMode !== 'off' && value.darkMode !== 'auto' && value.darkMode !== 'force')
    throw new Error('Invalid embed field "darkMode": expected "off", "auto" or "force".');
  if (typeof value.width !== 'number' || !Number.isFinite(value.width) || value.width <= 0)
    throw new Error('Invalid embed field "width": expected a finite positive number.');
  if (typeof value.getTheData !== 'boolean')
    throw new Error('Invalid embed field "getTheData": expected a boolean.');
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
