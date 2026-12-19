/**
 * What the symbol map tests start from: the tables an author pastes, the real operation runner
 * with the loaded sets in its context, and the settings every build keeps. Core tests may not
 * import `@openstudio/geography`, so the sets are the hand-built ones in `test/fixtures`.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { CLARITY_SNAPSHOT } from '../../src/theme/built-in';
import { csvFormat } from 'd3-dsv';
import { US_STATES, WORLD_COUNTRIES } from './map-geographies';
import { okResult } from './operation-assertions';
import { deriveChartType } from '../../src/chart-type';
import type { BundledGeographyId, LoadedGeography } from '../../src/geography/types';
import { pastedProject } from '../generate/projects';
import { dataTable } from '../generate/tables-custom';
import { applyOperation } from '../../src/operations/apply';
import type { OperationName, OperationResult } from '../../src/operations/types';
import type { StudioProject } from '../../src/project';
import { mapOf } from '../../src/spec-kind';
import type { GalleryTypeId } from '../../src/chart-types/types';

export const SYMBOL_MAP: GalleryTypeId = 'symbolMap';
export const CHOROPLETH: GalleryTypeId = 'choropleth';

/** The `chartType.choose` input that builds a symbol map on the US states. */
export const CHOOSE_SYMBOLS_ON_STATES = { type: SYMBOL_MAP, geography: 'us-states' };

/**
 * The size channel a symbol map writes for `field`: area proportional to value, from 0 to the
 * `largest` value among the drawn rows, at radii `range` (0 to 20 px unless the author set one).
 */
export function sizedBy(field: string, largest: number, range: [number, number] = [0, 20]) {
  return { field, type: 'quantitative', scale: { domain: [0, largest], range } };
}

type LoadedSets = Partial<Record<BundledGeographyId, LoadedGeography>>;
const BOTH_SETS: LoadedSets = { 'us-states': US_STATES, 'world-countries': WORLD_COUNTRIES };

/** Applies one operation with the given sets loaded, as the editor does after loading them. */
export function run(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  loaded: LoadedSets = BOTH_SETS,
): OperationResult {
  return applyOperation(
    project,
    { name, input },
    { now: () => 0, newId: () => 'id', geography: (id) => loaded[id] },
  );
}

/** The project and label of an operation that applied: the shared `okResult`. */
export const applied = okResult;

/** A table as the editor's paste makes it from `data` written as CSV, with its row ids. */
export function pastedTable(data: DataRow[]): StudioProject {
  return pastedProject(dataTable(data));
}

/** `rows` written as CSV, as the published data download writes them. */
export function csvText(rows: DataRow[]): string {
  return csvFormat(rows);
}

/** The symbol map `chartType.choose` makes of `table` on the US states. */
export function symbolMapOf(table: StudioProject): StudioProject {
  return applied(run(table, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES)).project;
}

/** The map a public project carries, or an explicit fixture error for another visualization. */
export function mapIn(project: StudioProject) {
  const map = mapOf(project.spec);
  if (!map) throw new Error('Expected a map.');
  return map;
}

/** Prepared row keys in source order, including unmatched places. */
export function regionKeysOf(project: StudioProject): unknown[] {
  return mapIn(project).data.map((row) => row['Region id']);
}

/** A project's spec as a map, with the boundaries left out of the comparison. */
export function mapWithoutFeatures(project: StudioProject) {
  const map = mapOf(project.spec);
  if (!map) throw new Error(`Expected a map, got ${deriveChartType(project.spec)}`);
  return { ...map, geo: { ...map.geo, features: undefined } };
}

/** What a pasted table's spec carries into any chart built from it. */
export const PASTED_SETTINGS = {
  chrome: { title: 'What does your data show?' },
  theme: CLARITY_SNAPSHOT,
  watermark: true,
};

/** The column types and row identity a pasted table gets, for the columns of `types`. */
export function pastedFields(types: Record<string, 'text' | 'number'>) {
  return {
    ...Object.fromEntries(Object.entries(types).map(([name, type]) => [name, { type }])),
    _rowId: { type: 'text', role: 'identity' },
  };
}

/** Cities with their coordinates and a number of visits; the visit counts are made up. */
export const CITY_VISITS: DataRow[] = dataTable([
  { City: 'Austin', Lat: 30.27, Lon: -97.74, Visits: 120 },
  { City: 'Columbus', Lat: 39.96, Lon: -83, Visits: 80 },
  { City: 'Atlanta', Lat: 33.75, Lon: -84.39, Visits: 95 },
]).rows;

/** The column types `CITY_VISITS` is read as. */
export const CITY_VISIT_TYPES = {
  City: 'text',
  Lat: 'number',
  Lon: 'number',
  Visits: 'number',
} as const;

/** Places with a value and no coordinates: the table a symbol map places on regions. */
export const STATE_VISITS: DataRow[] = dataTable([
  { State: 'Texas', Visits: 120 },
  { State: 'Ohio', Visits: 80 },
  { State: 'California', Visits: 95 },
  { State: 'Georgia', Visits: 60 },
]).rows;

/** The matched region ids of `STATE_VISITS`, in row order. */
export const STATE_VISIT_KEYS = ['48', '39', '06', '13'];

/**
 * Cities with a state, a region name, coordinates, two number columns and a column whose cells
 * read as numbers but are text ("1,204"), so every setting of `map.setSymbols` has a column to
 * point at. The numbers are made up.
 */
// Pasting these cells would change their types or values.
export const CITY_DETAILS: DataRow[] = [
  {
    City: 'Austin',
    State: 'Texas',
    Region: 'South',
    Lat: 30.27,
    Lon: -97.74,
    Visits: 120,
    Share: 0.4,
    Population: '1,204',
  },
  {
    City: 'Columbus',
    State: 'Ohio',
    Region: 'Midwest',
    Lat: 39.96,
    Lon: -83,
    Visits: 80,
    Share: 0.3,
    Population: '2,310',
  },
  {
    City: 'Atlanta',
    State: 'Georgia',
    Region: 'South',
    Lat: 33.75,
    Lon: -84.39,
    Visits: 95,
    Share: 0.2,
    Population: '3,118',
  },
  {
    City: 'Oakland',
    State: 'California',
    Region: 'West',
    Lat: 37.8,
    Lon: -122.27,
    Visits: 60,
    Share: 0.1,
    Population: '4,072',
  },
];

/** The matched region ids of `CITY_DETAILS`' states, in row order. */
export const CITY_DETAIL_KEYS = ['48', '39', '13', '06'];

/**
 * `rows` pasted, with `column` then read as text, which an author does in the data step when a
 * column of "1,204" cells should stay as written (a paste reads those as numbers).
 */
export function pastedWithTextColumn(rows: DataRow[], column: string): StudioProject {
  return applied(run(pastedTable(rows), 'data.setColumnType', { column, type: 'text' })).project;
}

/** `make`'s result, built on first use, so a build that throws fails the test that needs it. */
export function lazy<T>(make: () => T): () => T {
  let made: { value: T } | undefined;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}
