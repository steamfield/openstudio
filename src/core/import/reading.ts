/**
 * Reads a project's source again under another header-row and swap setting. The source's cells
 * are written back out as text in each column's format, undone to the grid as first pasted
 * (header row first, not swapped), then laid out under the new setting and read like a fresh
 * import, so every column's type and format are detected again.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { SourceReading, StudioProjectV2 } from '../project-format/types';
import { cellText } from '../reading/cells';
import { tableFromCells } from './table';
import type { ImportedData } from './types';

/** The reading a project records when it has no `sourceReading`. */
export const DEFAULT_READING: SourceReading = { headerRow: true, transposed: false };

/** A grid of text cells, row by row. */
type Grid = string[][];

/** The source columns the grid shows, in order: every key except the row identity. */
export function dataColumns(project: StudioProjectV2): string[] {
  const keys = [...new Set(project.source.flatMap(Object.keys))];
  return keys.filter(
    (key) => key !== project.sourceKey && project.sourceFields?.[key]?.role !== 'identity',
  );
}

/** The source as the grid shows it: the headings, then each row's cells as written. */
function writtenGrid(project: StudioProjectV2): Grid {
  const columns = dataColumns(project);
  const rows = project.source.map((row: DataRow) =>
    columns.map((column) => cellText(row[column], project.columns?.[column]?.format)),
  );
  return [columns, ...rows];
}

/** Rows become columns. The grid is rectangular, as every source is. */
function transposed(grid: Grid): Grid {
  return (grid[0] ?? []).map((_, column) => grid.map((row) => row[column] ?? ''));
}

/** "Column 1" to "Column N", the headings of a table read with no header row. */
function numberedHeadings(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `Column ${index + 1}`);
}

/** The grid as first pasted, from the written grid of a source read under `reading`. */
function pastedGrid(written: Grid, reading: SourceReading): Grid {
  const unheaded = reading.headerRow ? written : written.slice(1);
  return reading.transposed ? transposed(unheaded) : unheaded;
}

/** The grid as pasted, laid out under `reading`, with a header row first. */
function readGrid(pasted: Grid, reading: SourceReading): Grid {
  const laid = reading.transposed ? transposed(pasted) : pasted;
  return reading.headerRow ? laid : [numberedHeadings(laid[0]?.length ?? 0), ...laid];
}

/**
 * The project's source read again under `reading`, from its cells as written: with the first row
 * as data ("Column 1" onward as headings) or as the header, and with rows and columns swapped or
 * not. Each column's type and format come from reading its text again, and each row gets a new
 * identity from `id`.
 * @throws {ImportRefusedError} When the new headings are empty, repeated or reserved ("Give every
 * column a unique, nonempty heading."), or the table is over a limit.
 * @throws {ProjectFormatError} When no data row is left under the headings.
 */
export function rereadSource(
  project: StudioProjectV2,
  reading: SourceReading,
  id?: () => string,
): ImportedData {
  const current = project.sourceReading ?? DEFAULT_READING;
  const pasted = pastedGrid(writtenGrid(project), current);
  return tableFromCells(readGrid(pasted, reading), id);
}
