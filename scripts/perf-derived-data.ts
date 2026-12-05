/** Measures preparation and project serialization for a large derived-data recipe. */
import { tableProject } from '@openstudio/core/new-chart';
import { parseProject, prepareProject, serializeProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';

const ROWS = 20_000;
const RUNS = 7;
const rows = Array.from({ length: ROWS }, (_, index) => ({
  id: `row-${index}`,
  Date: new Date(Date.UTC(1900, index, 1)).toISOString().slice(0, 10),
  Revenue: 20 + (index % 17),
}));
const project = tableProject({ rows, fields: { Date: 'date', Revenue: 'number' }, key: 'id' });
const recipe: RecipeStep[] = [
  {
    id: 'quarter',
    owner: 'data',
    kind: 'summarize',
    groupby: ['Date'],
    field: 'Revenue',
    op: 'sum',
    period: { field: 'Date', unit: 'quarter' },
  },
  {
    id: 'calculate',
    owner: 'data',
    kind: 'derive',
    transform: { calculate: { op: '*', field: 'Revenue', value: 2 }, as: 'Adjusted' },
  },
  {
    id: 'running',
    owner: 'data',
    kind: 'derive',
    transform: {
      window: [{ op: 'cumsum', field: 'Adjusted', as: 'Running' }],
      sort: [{ field: 'Date' }],
    },
  },
  {
    id: 'rolling',
    owner: 'data',
    kind: 'derive',
    transform: {
      window: [{ op: 'mean', field: 'Running', as: 'Rolling' }],
      sort: [{ field: 'Date' }],
      frame: [-11, 0],
    },
  },
  {
    id: 'thin',
    owner: 'data',
    kind: 'derive',
    transform: { downsample: { points: 250, x: 'Date', y: 'Rolling' } },
  },
];
const prepared = prepareProject(project, recipe);
const first = prepared.spec.data[0] ?? {};
if (
  prepared.spec.data.length !== 250 ||
  !['Adjusted', 'Running', 'Rolling'].every((field) => field in first)
)
  throw new Error('The derived recipe did not prepare 250 rows with every derived column.');
const serialized = serializeProject(prepared);

/** Prints median and maximum elapsed milliseconds over the configured runs. */
function measure(name: string, run: () => unknown): void {
  const times = Array.from({ length: RUNS }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  console.log(
    `${name}: median ${times[Math.floor(times.length / 2)].toFixed(2)} ms, max ${times[times.length - 1].toFixed(2)} ms`,
  );
}

measure('prepareProject', () => prepareProject(project, recipe));
measure('parseProject', () => parseProject(serialized));
measure('serializeProject', () => serializeProject(prepared));
