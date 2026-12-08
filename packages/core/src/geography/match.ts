/** Matches the places in a map's rows to feature ids, and suggests which columns hold places. Pure. */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { FeatureIndex, GeographyMatch, MatchReport } from './types';

/**
 * Each row's feature id, or null when its place is unmatched, ambiguous or ignored, parallel to
 * `rows`, with the report of what matched. Never guesses and never refuses.
 */
export function matchRegions(
  _rows: readonly DataRow[],
  _match: GeographyMatch,
  _index: FeatureIndex,
): { keys: (string | null)[]; report: MatchReport } {
  throw new Error('not implemented');
}

/**
 * The columns to match on, best first: the one with the most matches, or `[]` when no column
 * matches more than half its rows.
 */
export function suggestMatchColumns(
  _rows: readonly DataRow[],
  _columns: readonly string[],
  _index: FeatureIndex,
): string[] {
  throw new Error('not implemented');
}
