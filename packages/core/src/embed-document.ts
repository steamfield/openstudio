/**
 * The chart document an embed page carries inline: the project's spec with only the shipped rows
 * and columns, its alt text and dark mode (RFC 11, "The folder").
 */

import {
  type ChromeText,
  type DarkMode,
  type DataRow,
  type GeoMapPointsLayer,
  type GeoMapSpec,
  generateAltText,
  type SequencePoint,
  type SequenceSpec,
} from '@opendata-ai/openchart-core';
import { ProjectFormatError } from './errors';
import { imageTitle } from './export-options';
import {
  hasRegion,
  isUnattached,
  pointColorChannel,
  pointKeyOnlyLabels,
  pointsOnRegions,
  pointsShareMapRows,
} from './geography/predicates';
import { REGION_KEY_FIELD } from './geography/types';
import { altTextOf } from './operations/alt-text';
import { requireCurrentRows } from './preparation';
import type { StudioProject } from './project';
import { transformWrites } from './recipe/transforms';
import { playbackProblem } from './sequence';
import { chartColumns, type ShippedData, shippedData } from './shipped-data';
import { chartOf, mapOf, type SupportedSpec } from './spec-kind';
import { darkModeOf } from './theme/dark-mode';

/** What an embed page reads. */
export interface EmbedDocument {
  format: 'openstudio-embed';
  version: 1;
  /** The runtime hash from the build manifest. */
  runtime: string;
  title: string;
  alt: string;
  spec: SupportedSpec;
  sequence?: SequenceSpec;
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

/**
 * `points` with only the columns its channels read, from `rows`: its own rows, or for a symbol
 * map the shipped map rows with their `Region id`, so symbols on regions still find them. A key
 * whose column `ships` leaves out is dropped when it only labels points (they are then labelled
 * by position).
 * @throws {EmbedRefusedError} When the point key does not ship and a label, time, callout or
 * inset needs it.
 */
function shippedPoints(
  points: GeoMapPointsLayer,
  rows: DataRow[],
  spec: GeoMapSpec,
  ships: (column: string) => boolean,
): GeoMapPointsLayer {
  const key = points.key?.field;
  const withheld = key !== undefined && !ships(key);
  if (withheld && !pointKeyOnlyLabels(spec)) throw new EmbedRefusedError(key);
  const channels = [
    points.longitude,
    points.latitude,
    points.size,
    pointColorChannel(points),
    points.text,
    points.textPriority,
    ...[points.tooltip ?? []].flat(),
    points.time,
    points.key,
    points.feature,
    typeof points.shape === 'object' ? points.shape : undefined,
  ];
  const columns = new Set(channels.flatMap((channel) => (channel?.field ? [channel.field] : [])));
  const next = structuredClone(points);
  if (withheld) {
    columns.delete(key);
    delete next.key;
  }
  next.data = rows.map((row) =>
    Object.fromEntries([...columns].map((field) => [field, row[field]])),
  );
  return next;
}

/**
 * The columns the embed's rows carry: the shipped columns, plus `Region id` for a matched map so
 * the embed can join its rows to regions, though the key is never published.
 */
function embedColumns({ columns, regionKeys }: ShippedData): Set<string> {
  return new Set(regionKeys ? [...columns, REGION_KEY_FIELD] : columns);
}

/** The shipped rows, each with its `Region id` when the map is keyed on matched regions. */
function embeddedRows({ rows, regionKeys }: ShippedData): DataRow[] {
  if (!regionKeys) return rows;
  return rows.map((row, position) => ({
    ...row,
    [REGION_KEY_FIELD]: regionKeys[position] ?? null,
  }));
}

function shippedSpec(project: StudioProject, shipped: ShippedData): SupportedSpec {
  const columns = embedColumns(shipped);
  const spec = structuredClone(project.spec);
  spec.data = embeddedRows(shipped);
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
    if (spec.points && pointsShareMapRows(project.spec, project.geography)) {
      // A symbol map ships its rows once, on the points: OpenChart draws a map with no rows of
      // its own as plain boundaries, with no key to join (the row id key never ships). Points on
      // regions carry only the rows that matched one, as the editor draws them.
      // An embed refuses a map whose boundaries are not attached, so every row's key is known.
      const drawn = pointsOnRegions(spec) ? spec.data.filter(hasRegion) : spec.data;
      spec.points = shippedPoints(spec.points, drawn, spec, (column) => columns.has(column));
      delete spec.encoding.key;
      spec.data = [];
    } else if (spec.points) {
      // A layer with rows of its own ships them whole, unless an explicit list leaves its key out.
      const listed = project.published?.columns;
      const ships = (column: string) => !Array.isArray(listed) || listed.includes(column);
      spec.points = shippedPoints(spec.points, spec.points.data, spec, ships);
    }
  }
  return spec;
}

/**
 * The refusal for exporting a map whose boundaries are not attached, which would draw the saved
 * placeholder. Embeds and image export both refuse with it.
 */
export const UNATTACHED_EXPORT_REFUSAL =
  "The map hasn't loaded yet. Press Try again on the map, then export.";

/** The actual row sets in the embed, without the values or internal map joins. */
export interface ReaderTable {
  columns: string[];
  rows: number;
}

function readerTable(rows: DataRow[], map: boolean): ReaderTable {
  const columns = [...new Set(rows.flatMap(Object.keys))];
  return {
    rows: rows.length,
    columns: map ? columns.filter((name) => name !== REGION_KEY_FIELD) : columns,
  };
}

function projectEmbed(project: StudioProject, shipped: ShippedData) {
  const map = mapOf(project.spec);
  if (map && isUnattached(map.geo.features))
    throw new ProjectFormatError(UNATTACHED_EXPORT_REFUSAL);
  const columns = embedColumns(shipped);
  if (Array.isArray(project.published?.columns)) {
    const missing = chartColumns(project.spec).find((field) => !columns.has(field));
    if (missing) throw new EmbedRefusedError(missing);
  }
  const spec = shippedSpec(project, shipped);
  const sequence = publishedSequence(project, spec);
  return { spec, sequence };
}

/** A blocked embed does not prevent a separate Publish CSV download. */
export interface Publication {
  shipped: ShippedData;
  embed:
    | {
        spec: SupportedSpec;
        sequence?: SequenceSpec;
        table: ReaderTable;
        points?: ReaderTable;
      }
    | EmbedRefusedError
    | ProjectFormatError;
  offer: ReaderTable | 'off' | 'unavailable';
  staying: string[];
}

/**
 * Inspect the same snapshot as export. Keep missing selections separate from an off switch.
 * @throws {ProjectFormatError} When a broken recipe leaves the previous rows on the desk.
 */
export function inspectPublication(project: StudioProject): Publication {
  requireCurrentRows(project);
  const shipped = shippedData(project);
  const csv = shipped.getTheData;
  const offer = csv
    ? { columns: csv.columns, rows: csv.rows.length }
    : project.published?.getTheData === undefined
      ? 'off'
      : 'unavailable';
  const staying = shipped.withheld.filter((name) => !csv?.columns.includes(name));
  let embed: Publication['embed'];
  try {
    const { spec, sequence } = projectEmbed(project, shipped);
    const map = mapOf(spec);
    embed = {
      spec,
      sequence,
      table: readerTable(spec.data, !!map),
      ...(map?.points ? { points: readerTable(map.points.data, true) } : {}),
    };
  } catch (error) {
    if (!(error instanceof EmbedRefusedError || error instanceof ProjectFormatError)) throw error;
    embed = error;
  }
  return { shipped, embed, offer, staying };
}

/**
 * Builds the embed document from the project's spec (not the preview-year spec) and shipped data.
 * @throws {EmbedRefusedError} When an explicit published column list omits a column the spec reads.
 * @throws {ProjectFormatError} {@link UNATTACHED_EXPORT_REFUSAL} for a map whose boundaries are not attached.
 * @throws {ProjectFormatError} From {@link requireCurrentRows} when a broken recipe left the previous rows in the spec.
 */
export function embedDocument(project: StudioProject, input: EmbedDocumentInput): EmbedDocument {
  requireCurrentRows(project);
  const shipped = shippedData(project);
  const { spec, sequence } = projectEmbed(project, shipped);
  const chart = chartOf(spec);
  const title = imageTitle(project);
  const subtitle = text(spec.chrome?.subtitle);
  return {
    format: 'openstudio-embed',
    version: 1,
    runtime: input.runtime,
    title,
    alt:
      altTextOf(spec) ||
      (chart ? generateAltText(chart, spec.data) : [title, subtitle].filter(Boolean).join('. ')),
    spec,
    ...(sequence ? { sequence } : {}),
    darkMode: darkModeOf(project),
    width: input.width,
    getTheData: Boolean(shipped.getTheData?.columns.length),
  };
}

/** Draft notes never leave the editor. Resolve point anchors again using only published rows. */
function publishedSequence(project: StudioProject, spec: SupportedSpec): SequenceSpec | undefined {
  if (!project.sequence) return;
  const sequence = structuredClone(project.sequence);
  const views = [sequence.intro?.spec, ...sequence.steps.map((s) => s.spec)];
  if (sequence.annotations) {
    const used = new Set(
      views.flatMap(
        (v) => v?.annotations?.filter((a) => a.visible !== false).map((a) => a.ref) ?? [],
      ),
    );
    const drafts = new Set(sequence.annotations.filter((a) => !used.has(a.id)).map((a) => a.id));
    sequence.annotations = sequence.annotations.filter((a) => used.has(a.id));
    for (const view of views)
      if (view?.annotations) view.annotations = view.annotations.filter((a) => !drafts.has(a.ref));
  }
  const available = new Set(spec.data.flatMap((row) => Object.keys(row)));
  if (!('type' in spec)) {
    for (const transform of spec.transform ?? [])
      for (const { name } of transformWrites(transform)) available.add(name);
  }
  const checkPoint = (point: SequencePoint): void => {
    if ('and' in point) point.and.forEach(checkPoint);
    else if (!available.has(point.field)) throw new EmbedRefusedError(point.field);
  };
  for (const note of sequence.annotations ?? []) if ('point' in note) checkPoint(note.point);
  const problem = playbackProblem(spec, sequence);
  if (problem)
    throw new ProjectFormatError(`Check the sequence against the published data. ${problem}`);
  return sequence;
}
