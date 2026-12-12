/** Helpers and fixtures shared by the choropleth chart type tests beside it. */

/**
 * The choropleth chart type (RFC 08): its registry entry, `fits`, what
 * `chartType.choose` builds from a table and a loaded geography, and how a map's type is derived.
 * Operations run through the real `applyOperation`. Core may not import `@openstudio/geography`,
 * so the loaded sets are small hand-written topologies shaped as `enrich` writes them.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { csvFormat } from 'd3-dsv';
import { US_STATES, WORLD_COUNTRIES } from '../../test/fixtures/map-geographies';
import type { LoadedGeography } from '../geography/types';
import { newChartFromText } from '../new-chart';
import { applyOperation } from '../operations/apply';
import type { OperationName, OperationResult } from '../operations/types';
import type { StudioProject } from '../project';

export const LOADED: Record<string, LoadedGeography> = {
  'us-states': US_STATES,
  'world-countries': WORLD_COUNTRIES,
};

export function runPasted(
  project: StudioProject,
  name: OperationName,
  input: unknown,
): OperationResult {
  return applyOperation(
    project,
    { name, input },
    { now: () => 0, newId: () => 'id', geography: (id) => LOADED[id] },
  );
}

export function appliedPasted(result: OperationResult) {
  if (!result.ok) throw new Error(`${result.reason}: ${result.message}`);
  return result;
}

export const STATE_RATES_PASTED: DataRow[] = [
  { State: 'Texas', Rate: 4.2 },
  { State: 'Ohio', Rate: 4.6 },
  { State: 'California', Rate: 5.4 },
];

/** A table as the editor's paste makes it from CSV text, with its row ids. */
export function pastedTablePasted(data: DataRow[]): StudioProject {
  return newChartFromText(csvFormat(data));
}

export function choropleth(table = pastedTablePasted(STATE_RATES_PASTED)): StudioProject {
  return appliedPasted(
    runPasted(table, 'chartType.choose', { type: 'choropleth', geography: 'us-states' }),
  ).project;
}
