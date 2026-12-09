/**
 * The buttons a data check's fixes become in the Match section: the words on each, and the
 * operation it runs or the step it opens. Pure, so the choices (which value "Keep only" keeps,
 * which column becomes the state column) are tested without a browser.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { MapDataFix } from '@openstudio/core/geography/data-checks';
import type { FeatureIndex, GeographyMatch } from '@openstudio/core/geography/types';
import type { OperationCall } from '@openstudio/core/operations/types';

/** A fix as a button: its words and what pressing it does. */
export type FixAction =
  | { label: string; kind: 'run'; call: OperationCall }
  | { label: string; kind: 'open-data' };

/** What the fixes read from the map. */
export interface FixContext {
  /** The prepared rows the map draws. */
  rows: readonly DataRow[];
  /** The columns the rows show an author, in table order. */
  columns: readonly string[];
  /** How the map's places match now. */
  match: GeographyMatch | undefined;
  /** The value column the map colors by. */
  measure: string | undefined;
  /** The loaded set's index, for finding a state column for counties. */
  index: FeatureIndex | undefined;
}

/** The summary operation each combine fix names, with its button word. */
const SUMMARIES = { sum: 'Sum', mean: 'Average' } as const;

/** Header words that say a column holds a rate or a share, which adding rows would not keep. */
const RATE_WORDS: ReadonlySet<string> = new Set(['rate', 'percent', 'share', 'per']);

/**
 * The order of the Sum and Average buttons for `measure`: Average first when the column is read
 * as percents or its header has a rate word ("Unemployment rate", "Deaths per 100k"), as whole
 * words, so "Generated" is no rate; else Sum first.
 */
export function combineOrder(
  measure: string | undefined,
  percent: boolean,
): readonly ('sum' | 'mean')[] {
  const words = (measure ?? '').toLowerCase().split(/[^a-z]+/);
  const rate =
    percent || (measure ?? '').includes('%') || words.some((word) => RATE_WORDS.has(word));
  return rate ? ['mean', 'sum'] : ['sum', 'mean'];
}

/**
 * `fixes` with their Sum and Average in `order` (from {@link combineOrder}), every other fix where
 * it was, so a data check's buttons and the Several rows group offer the two in one order.
 */
export function inCombineOrder(
  fixes: readonly MapDataFix[],
  order: readonly ('sum' | 'mean')[],
): MapDataFix[] {
  const rank = (fix: MapDataFix) => (fix.summary ? order.indexOf(fix.summary) : order.length);
  const combines = fixes
    .filter(({ kind }) => kind === 'combine-rows')
    .sort((a, b) => rank(a) - rank(b));
  let next = 0;
  return fixes.map((fix) => (fix.kind === 'combine-rows' ? (combines[next++] ?? fix) : fix));
}

/** A cell as the Data filter compares it: its text, or undefined for an empty cell. */
function cellText(cell: unknown): string | undefined {
  if (typeof cell === 'string') return cell === '' ? undefined : cell;
  if (typeof cell === 'number' || typeof cell === 'boolean') return String(cell);
  return undefined;
}

/** The value of `column` in the map's last row that has one: the row the map shows today. */
function lastValue(rows: readonly DataRow[], column: string): string | undefined {
  for (let position = rows.length - 1; position >= 0; position -= 1) {
    const text = cellText(rows[position]?.[column]);
    if (text !== undefined) return text;
  }
  return undefined;
}

/**
 * The column that, read as each county's state, leaves the most rows naming exactly one region;
 * undefined when no column does better than none.
 */
export function stateColumnFor(
  context: Pick<FixContext, 'rows' | 'columns' | 'index'>,
  county: string,
): string | undefined {
  const { rows, columns, index } = context;
  if (!index) return undefined;
  const resolved = (state: string) =>
    rows.filter((row) => {
      const place = cellText(row[county]);
      const parent = cellText(row[state]);
      return (
        place !== undefined && parent !== undefined && index.lookup(place, parent).length === 1
      );
    }).length;
  const ranked = columns
    .filter((column) => column !== county)
    .map((column) => ({ column, resolved: resolved(column) }))
    .filter((candidate) => candidate.resolved > 0)
    .sort((a, b) => b.resolved - a.resolved);
  return ranked[0]?.column;
}

/** The summary step that combines each place's rows into one, or undefined without a measure. */
function combineAction(fix: MapDataFix, context: FixContext): FixAction | undefined {
  const { match, measure } = context;
  if (!match || measure === undefined || fix.summary === undefined) return undefined;
  return {
    label: SUMMARIES[fix.summary],
    kind: 'run',
    call: {
      name: 'data.setSummary',
      input: { groupby: match.columns, field: measure, op: fix.summary },
    },
  };
}

/** Matching by the county column and the state column found for it. */
function chooseColumnsAction(context: FixContext): FixAction | undefined {
  const county = context.match?.columns[0];
  if (county === undefined || context.match?.columns.length !== 1) return undefined;
  const state = stateColumnFor(context, county);
  if (state === undefined) return undefined;
  return {
    label: `Match by ${county} and ${state}`,
    kind: 'run',
    call: { name: 'map.setMatchColumns', input: { columns: [county, state] } },
  };
}

/** Keeping only the rows whose `column` holds the value the map shows today. */
function keepOneAction(fix: MapDataFix, context: FixContext): FixAction | undefined {
  if (fix.column === undefined) return undefined;
  const value = lastValue(context.rows, fix.column);
  if (value === undefined) return undefined;
  return {
    label: `Keep only ${value}`,
    kind: 'run',
    call: { name: 'data.setFilter', input: { column: fix.column, value } },
  };
}

/**
 * The button for `fix`, or undefined when the Match section has none for it: the geography and
 * match report fixes live in their own controls, and a fix whose value cannot be found is left out
 * rather than guessed.
 */
export function fixAction(fix: MapDataFix, context: FixContext): FixAction | undefined {
  switch (fix.kind) {
    case 'go-to-data':
      return {
        label: fix.column === undefined ? 'Go to Data' : `Open ${fix.column} in Data`,
        kind: 'open-data',
      };
    case 'combine-rows':
      return combineAction(fix, context);
    case 'choose-columns':
      return chooseColumnsAction(context);
    case 'keep-one-value':
      return keepOneAction(fix, context);
    default:
      return undefined;
  }
}
