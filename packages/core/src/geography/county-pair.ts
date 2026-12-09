/**
 * The county and state column pair a two-part set (counties) matches a table on. Pure. Many
 * county names repeat across states, so a `County,State` table matches far more rows as a pair
 * than its county column alone; `suggestMatchColumns` offers the pair when it does.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { cellText } from './place-cell';
import type { FeatureIndex } from './types';

/** A pair of columns and how many rows it finds exactly one region for. */
export interface ColumnPair {
  columns: [place: string, parent: string];
  matches: number;
}

/** Rows whose `column` cell names a parent of the set's regions: a state by name, code or FIPS. */
function parentRows(rows: readonly DataRow[], column: string, index: FeatureIndex): number {
  return rows.filter((row) => {
    const text = cellText(row[column]);
    return text !== '' && index.named(text).length > 0;
  }).length;
}

/** Rows whose `place` cell finds exactly one region under its `parent` cell. */
function pairRows(rows: readonly DataRow[], place: string, parent: string, index: FeatureIndex) {
  return rows.filter((row) => {
    const name = cellText(row[place]);
    const under = cellText(row[parent]);
    return name !== '' && under !== '' && index.lookup(name, under).length === 1;
  }).length;
}

/** The first of `items` with the highest `score`; undefined when there are none. */
function leftmostBest<T>(items: readonly T[], score: (item: T) => number) {
  let best: { item: T; score: number } | undefined;
  for (const item of items) {
    const scored = score(item);
    if (!best || scored > best.score) best = { item, score: scored };
  }
  return best;
}

/**
 * The best place and parent pair among `columns`, or undefined when no column names parents on
 * more than half the rows (always so for a set whose regions have no parent, like states). The
 * parent column is the one naming parents on the most rows, the leftmost on a tie; the place
 * column the one that then finds a region on the most rows, the leftmost on a tie.
 */
export function placeParentPair(
  rows: readonly DataRow[],
  columns: readonly string[],
  index: FeatureIndex,
): ColumnPair | undefined {
  const parent = leftmostBest(columns, (column) => parentRows(rows, column, index));
  if (!parent || parent.score * 2 <= rows.length) return undefined;
  const places = columns.filter((column) => column !== parent.item);
  const place = leftmostBest(places, (column) => pairRows(rows, column, parent.item, index));
  if (!place || place.score === 0) return undefined;
  return { columns: [place.item, parent.item], matches: place.score };
}
