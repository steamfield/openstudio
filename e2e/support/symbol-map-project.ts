/**
 * Bun entry: prints the project file of a symbol map placed by coordinates, built from a pasted
 * table by core's `chartType.choose` on the real US states set. Run by `symbolMapProjectText` in
 * `maps.ts`; arguments are the chart title and the table's CSV.
 */
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { serializeProject } from '@openstudio/core/project';
import { loadGeography } from '../../packages/geography/src/load';

const [title, csv] = process.argv.slice(2);
if (title === undefined || csv === undefined) throw new Error('Usage: symbol-map-project.ts TITLE CSV');
const states = await loadGeography('us-states');
const result = applyOperation(
  newChartFromText(csv),
  { name: 'chartType.choose', input: { type: 'symbolMap', geography: 'us-states' } },
  { now: () => 0, newId: () => 'id', geography: (id) => (id === 'us-states' ? states : undefined) },
);
if (!result.ok) throw new Error(`${result.reason}: ${result.message}`);
const { project } = result;
process.stdout.write(
  serializeProject({
    ...project,
    spec: { ...project.spec, chrome: { ...project.spec.chrome, title } },
  }),
);
