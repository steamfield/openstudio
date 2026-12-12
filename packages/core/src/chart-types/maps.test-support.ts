/** Helpers and fixtures shared by the choropleth chart type tests beside it. */

/**
 * The choropleth chart type (RFC 08): its registry entry, `fits`, what
 * `chartType.choose` builds from a table and a loaded geography, and how a map's type is derived.
 * Operations run through the real `applyOperation`. Core may not import `@openstudio/geography`,
 * so the loaded sets are small hand-written topologies shaped as `enrich` writes them.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { applied, pastedTable, run } from '../../test/fixtures/symbol-map-tables';
import { dataTable } from '../../test/generate/tables-custom';
import type { StudioProject } from '../project';

export const STATE_RATES_PASTED: DataRow[] = dataTable([
  { State: 'Texas', Rate: 4.2 },
  { State: 'Ohio', Rate: 4.6 },
  { State: 'California', Rate: 5.4 },
]).rows;

export function choropleth(table = pastedTable(STATE_RATES_PASTED)): StudioProject {
  return applied(run(table, 'chartType.choose', { type: 'choropleth', geography: 'us-states' }))
    .project;
}
