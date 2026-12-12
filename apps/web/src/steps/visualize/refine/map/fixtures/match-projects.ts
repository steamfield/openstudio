/**
 * The map projects the Geography and Match section tests start from, built the way the product
 * builds them: pasted text through `newChartFromText`, then `chartType.choose` with the editor's own
 * loader supplying the set, then the operations an author's presses would run.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import {
  type BundledGeographyId,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { csvParse } from 'd3-dsv';
import { ensureGeography, loadedGeography } from '../../../../../charts/geography';

/** Pasted tables, each the starting point of one kind of match report. */
export const TABLES = {
  /** Three states, every place matched. */
  matched: 'State,Rate\nTexas,4.2\nOhio,3.1\nCalifornia,5.4',
  /** Texas twice, and three places that are not states. */
  partly:
    'State,Rate\nTexas,4.1\nTexas,4.3\nOhio,3.1\nCalifornia,5.4\nUnited States,4\nPennsylvnia,3.8\nNarnia,2',
  /** Three states and three places that are not states, no place twice. */
  unmatched:
    'State,Rate\nTexas,4.2\nOhio,3.1\nCalifornia,5.4\nUnited States,4\nPennsylvnia,3.8\nNarnia,2',
  /** Postal codes that all match, and names with a typo in one. */
  twoPlaceColumns: 'Name,Code,Rate\nTexas,TX,4.2\nOhio,OH,3.1\nCalfornia,CA,5.4',
  /** Two years for every state, the later year last. */
  yearly:
    'State,Year,Rate\nTexas,2023,4.1\nTexas,2024,4.3\nOhio,2023,3.1\nOhio,2024,3.3\nCalifornia,2023,5.4\nCalifornia,2024,5',
  /** Cells the importer reads as text, which a color scale cannot use. */
  textRates: 'State,Rate\nTexas,"1,204"\nOhio,880\nCalifornia,312*',
  /** A place cell left empty. */
  emptyPlace: 'State,Rate\nTexas,4.2\nOhio,3.1\n,2.5',
  /** Two counties named Washington County, in Oregon and Georgia, and a county found once. */
  countyNames:
    'County,State,Rate\nMultnomah County,Oregon,2.9\nWashington County,Oregon,3.3\nWashington County,Georgia,3.5',
  /** Baltimore is both a county and an independent city in Maryland. */
  baltimore:
    'County,State,Rate\nBaltimore,Maryland,4.1\nMultnomah County,Oregon,2.9\nWashington County,Oregon,3.3',
} as const;

/** Three matched states and `count` places named "Place 0", "Place 1" and so on. */
export function tableWithUnmatched(count: number): string {
  const places = Array.from({ length: count }, (_, index) => `Place ${index},${index % 7}`);
  return ['State,Rate', 'Texas,4', 'Ohio,3', 'California,5', ...places].join('\n');
}

/**
 * The project after `chartType.choose` of a choropleth on `table` over the loaded set, then each of
 * `calls` as an author's press would run it.
 * @throws {Error} When an operation refuses, naming it.
 */
export async function mapProjectFrom(
  table: string,
  geography: BundledGeographyId,
  type: 'choropleth' | 'symbolMap',
  calls: OperationCall[] = [],
): Promise<StudioProject> {
  await ensureGeography(geography);
  let counter = 0;
  const context = { now: () => 0, newId: () => `step-${++counter}`, geography: loadedGeography };
  let project = pastedProject(dataTable(csvParse(table)));
  const choose: OperationCall = {
    name: 'chartType.choose',
    input: { type, geography },
  };
  for (const call of [choose, ...calls]) {
    const result = applyOperation(project, call, context);
    if (!result.ok) throw new Error(`${call.name} did not apply: ${result.message}`);
    project = result.project;
  }
  return project;
}

/** A choropleth made by choosing the real boundary set over generated spreadsheet pins. */
export function choroplethOf(
  table: string,
  geography: BundledGeographyId,
  calls: OperationCall[] = [],
): Promise<StudioProject> {
  return mapProjectFrom(table, geography, 'choropleth', calls);
}

/** A US states choropleth over `table`, matched on State unless `calls` change it. */
export function statesMap(table: string, calls: OperationCall[] = []): Promise<StudioProject> {
  return choroplethOf(table, 'us-states', calls);
}

/** A US counties choropleth over `table`, matched on the columns named. */
export function countiesMap(table: string, columns: string[]): Promise<StudioProject> {
  return choroplethOf(table, 'us-counties', [{ name: 'map.setMatchColumns', input: { columns } }]);
}

/** Leaves `places` off the map. */
export function leaveOff(...places: string[]): OperationCall {
  return { name: 'map.ignorePlace', input: { places, ignored: true } };
}

/**
 * A world countries map as a saved file holds it, with the placeholder boundaries and no set
 * loaded. It stands in for a chart opened when the set will not load, which no steps can produce.
 */
// Unattached topology is the saved failure state; generating a drawn map would attach its boundaries.
export function savedWorldMap(): StudioProject {
  const spec: GeoMapSpec = {
    type: 'map',
    data: [
      { Country: 'Japan', Rate: 2.6 },
      { Country: 'Brazil', Rate: 7.9 },
      { Country: 'Atlantis', Rate: 1 },
    ],
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rates by country' },
  };
  return {
    ...newProject(spec),
    geography: {
      source: { kind: 'bundled', id: 'world-countries' },
      match: { columns: ['Country'] },
    },
  };
}
