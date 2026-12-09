/**
 * The maps walkthrough's table and what its panel reads from the project. The table is the
 * landing map's real BLS state unemployment rates with Pennsylvania misspelled, read through the
 * editor's importer and shown as a table, so the walkthrough starts where an author who pasted it
 * would. The match counts come from the `Region id` values the real matcher writes on each row.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import {
  STATE_UNEMPLOYMENT,
  UNEMPLOYMENT_SOURCE,
} from '../../../components/landing/maps/state-unemployment';
import { readPastedTable } from '../../../lib/studio-data';
import {
  demoContext,
  type OperationCall,
  runOperation,
  type StudioProject,
} from '../../../lib/studio-demo';
import { type LoadedGeography, withGeography } from '../../../lib/studio-map';
import { MAPS_ID, MEANT, MISSPELLED } from './maps-script';

/** The column that names each row's place, and the column the map colors by. */
export const PLACE = 'State';
export const VALUE = 'Rate';
const REGION_ID = 'Region id';

/** The table as pasted: a header, then one line per state, with Pennsylvania misspelled. */
function pastedText(): string {
  const rows = STATE_UNEMPLOYMENT.map(({ State, Rate }) =>
    [State === MEANT.name ? MISSPELLED : State, Rate].join('\t'),
  );
  return [`${PLACE}\t${VALUE}`, ...rows].join('\n');
}

/** The steps that make the starting table: shown as a table, five rows a page, titled and sourced. */
const START_STEPS: readonly OperationCall[] = [
  { name: 'chartType.choose', input: { type: 'table' } },
  { name: 'table.setRowsPerPage', input: { rowsPerPage: 5 } },
  { name: 'text.set', input: { key: 'title', text: 'Unemployment rate by state, October 2026' } },
  { name: 'text.set', input: { key: 'source', text: UNEMPLOYMENT_SOURCE } },
];

/**
 * The table the walkthrough starts from.
 * @throws {Error} When the table does not read or core refuses a starting step, naming the step.
 */
export function start(): StudioProject {
  const read = readPastedTable(pastedText());
  if (!read.ok) throw new Error(`The maps walkthrough's table did not read: ${read.message}`);
  const context = demoContext(`${MAPS_ID} start`, () => 1000);
  return START_STEPS.reduce((project, call) => {
    const result = runOperation(project, call, context);
    if (!result.ok)
      throw new Error(`The maps walkthrough's ${call.name} refused: ${result.message}`);
    return result.project;
  }, read.project);
}

/** The context the walkthrough's operations run in, with the US states once they have loaded. */
export function mapsContext(states: LoadedGeography | null) {
  const context = demoContext(MAPS_ID, () => 1000);
  return states ? withGeography(context, states) : context;
}

/** The map in `project`, or null while it is still a table. */
export function mapOf(project: StudioProject): GeoMapSpec | null {
  return 'geo' in project.spec ? (project.spec as GeoMapSpec) : null;
}

/** What the Match section reports: places in the table, how many matched, and the ones that didn't. */
export type MatchCounts = { places: number; matched: number; unmatched: string[] };

/** The match counts of `map`, read from the `Region id` the matcher wrote on each row. */
export function matchCounts(map: GeoMapSpec): MatchCounts {
  const keyed = new Map<string, boolean>();
  for (const row of map.data as Record<string, unknown>[]) {
    const place = String(row[PLACE] ?? '');
    keyed.set(place, (keyed.get(place) ?? false) || row[REGION_ID] != null);
  }
  const unmatched = [...keyed].filter(([, matched]) => !matched).map(([place]) => place);
  return { places: keyed.size, matched: keyed.size - unmatched.length, unmatched };
}

/** The Scale control's value and the Color section's summary, as the editor writes them. */
export function colorScale(map: GeoMapSpec): { mode: 'continuous' | 'stepped'; summary: string } {
  const scale = map.encoding.color && 'scale' in map.encoding.color ? map.encoding.color.scale : {};
  if (scale?.type !== 'quantile') return { mode: 'continuous', summary: 'Continuous' };
  const steps = Array.isArray(scale.range) ? scale.range.length : 0;
  return { mode: 'stepped', summary: `${steps} steps, equal counts` };
}
