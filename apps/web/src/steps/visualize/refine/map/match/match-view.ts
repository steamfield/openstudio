/**
 * What Refine's Match section shows for a map's match report and data checks: the heading's
 * count, which data checks it states, and whether the report's lists show. Pure; it reads the
 * report and issues `useMapData` gives and never matches anything itself.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { MapDataIssue, MapDataIssueCode } from '@openstudio/core/geography/data-checks';
import { type MatchReport, REGION_KEY_FIELD } from '@openstudio/core/geography/types';

/** The data checks the Match section states; the Color section states the midpoint's. */
const MATCH_CODES: ReadonlySet<MapDataIssueCode> = new Set([
  'too-few-columns',
  'no-place-column',
  'places-in-headers',
  'several-rows-per-place',
  'county-needs-state',
  'value-is-text',
  'no-value-column',
]);

/**
 * Checks that say the places did not match as a whole, so listing each place would only repeat
 * them: the fix is a different column, not a region per place.
 */
const REPORT_HIDDEN_BY: ReadonlySet<MapDataIssueCode> = new Set([
  'too-few-columns',
  'no-place-column',
  'places-in-headers',
  'county-needs-state',
]);

/** What the Match section shows once its set has loaded. */
export interface MatchView {
  /** The heading's summary, such as "48 of 50"; empty while there is no report. */
  meta: string;
  /** The data checks stated as notes, in core's order. */
  notes: MapDataIssue[];
  /** The `partly-matched` check, stated with the report under it. */
  partly: MapDataIssue | undefined;
  /** Whether the report's lists show (not matched, matches two regions, several rows, left off). */
  showsLists: boolean;
  /** Whether the several-rows list shows; the `several-rows-per-place` note replaces it. */
  showsDuplicates: boolean;
  /** "All 51 places matched." when nothing is left to fix, else undefined. */
  allMatched: string | undefined;
}

/** `count` grouped the way the editor writes counts: "3,000". */
export function formatCount(count: number): string {
  return count.toLocaleString('en-US');
}

/** How many of a region's values its row note lists before counting the rest. */
const LISTED_VALUES = 3;

/** A cell as a row note shows it: numbers grouped as the editor writes them, text as is. */
function valueText(cell: unknown): string {
  if (typeof cell === 'number') return cell.toLocaleString('en-US', { maximumFractionDigits: 6 });
  if (cell === null || cell === undefined || cell === '') return 'no value';
  return String(cell);
}

/** `items` as a sentence lists them: "a", "a and b", "a, b and c". */
function andList(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/**
 * Each duplicated region's `measure` values in row order, as its row note reads them ("4.1 and
 * 4.3", "4.1, 4.3, 4.5 and 2 more"), by region id. Reads the `Region id` the prepared rows carry.
 */
export function duplicateValues(
  rows: readonly DataRow[],
  duplicates: MatchReport['duplicates'],
  measure: string | undefined,
): ReadonlyMap<string, string> {
  if (measure === undefined) return new Map();
  return new Map(
    duplicates.map(({ featureId }) => {
      const cells = rows.filter((row) => row[REGION_KEY_FIELD] === featureId);
      const listed = cells.slice(0, LISTED_VALUES).map((row) => valueText(row[measure]));
      const rest = cells.length - listed.length;
      return [featureId, andList(rest > 0 ? [...listed, `${rest} more`] : listed)];
    }),
  );
}

/** Places the report counts: matched, not matched and matching two regions; not those left off. */
function placesCounted(report: MatchReport): number {
  return report.matched.length + report.unmatched.length + report.ambiguous.length;
}

/** The view of `report` and `issues` for the Match section. */
export function matchView(report: MatchReport | undefined, issues: MapDataIssue[]): MatchView {
  const notes = issues.filter(({ code }) => MATCH_CODES.has(code));
  const partly = issues.find(({ code }) => code === 'partly-matched');
  const hidden = notes.some(({ code }) => REPORT_HIDDEN_BY.has(code));
  const showsLists = report !== undefined && !hidden;
  const settled = report !== undefined && report.unmatched.length + report.ambiguous.length === 0;
  return {
    meta: metaOf(report, hidden),
    notes,
    partly: showsLists ? partly : undefined,
    showsLists,
    showsDuplicates: !notes.some(({ code }) => code === 'several-rows-per-place'),
    allMatched:
      showsLists && settled
        ? `All ${formatCount(report.matched.length)} places matched.`
        : undefined,
  };
}

function metaOf(report: MatchReport | undefined, hidden: boolean): string {
  if (report === undefined) return '';
  if (hidden) return 'Not matched';
  return `${formatCount(report.matched.length)} of ${formatCount(placesCounted(report))}`;
}
