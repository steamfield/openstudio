/**
 * The charts the operations are run on, made as a person makes them: paste a table, choose a type,
 * then set what an operation needs to find there. Each is started once and never mutated.
 */
import { csvFormat } from 'd3-dsv';
import { LOADED_SETS } from '../../test/fixtures/map-geographies';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { sequentialIds } from '../../test/generate/ids';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import type { TypedOperationCall } from '../operations/registry';
import type { StudioProject } from '../project';

/** Ids that count up from `new-1`, past any the project already has. */
function unusedIds(project: StudioProject): () => string {
  const saved = JSON.stringify(project);
  const next = sequentialIds('new');
  return () => {
    let id = next();
    while (saved.includes(`"${id}"`)) id = next();
    return id;
  };
}

/** `project` after `calls`, in order, with the maps' boundaries loaded as the editor has them. */
export function after(
  project: StudioProject,
  ...calls: readonly TypedOperationCall[]
): StudioProject {
  const newId = unusedIds(project);
  return calls.reduce(
    (current, { name, input }) =>
      applyOk(current, name, input, { newId, geography: LOADED_SETS }).project,
    project,
  );
}

const STATES = ['Alabama', 'California', 'Georgia', 'Texas'];
const YEARLY = dataTable(
  ['2023-01-01', '2024-01-01', '2025-01-01'].flatMap((Year, year) =>
    ['North', 'South'].map((Region, region) => ({
      Year,
      Region,
      Rate: 10 + year * 3 + region,
      Revenue: 200 + year * 30 + region * 7,
    })),
  ),
);

/** One row per state, with two measures, a category and a place on the map. */
export const STATE_TABLE = pastedProject(
  dataTable(
    STATES.map((State, index) => ({
      State,
      Area: index % 2 ? 'West' : 'South',
      Rate: 3 + index,
      Goal: 5 + index,
      Lat: 30 + index,
      Lon: -90 - index,
    })),
  ),
);

/** Bars of Rate by State, with nothing else set. */
export const BARS = after(STATE_TABLE, {
  name: 'chartType.choose',
  input: { type: 'bar', assignment: { labels: ['State'], values: ['Rate'] } },
});

/** Two lines over three years, one per Region. */
export const LINES = after(pastedProject(YEARLY), {
  name: 'chartType.choose',
  input: {
    type: 'line',
    assignment: { labels: ['Year'], values: ['Rate'], groupBy: ['Region'] },
  },
});

/** The lines with one text note, whose id is `new-1`. */
export const NOTED = after(LINES, {
  name: 'annotation.add',
  input: { draft: { kind: 'text', x: '2024-01-01', y: '13', text: '2024 peak' } },
});

/** A dot per state, at its Rate. */
export const DOTS = after(STATE_TABLE, {
  name: 'chartType.choose',
  input: { type: 'dot', assignment: { labels: ['State'], values: ['Rate'] } },
});

/** Columns per year, one per Region side by side. */
export const GROUPED = after(pastedProject(YEARLY), {
  name: 'chartType.choose',
  input: {
    type: 'grouped-column',
    assignment: { labels: ['Year'], values: ['Rate'], groupBy: ['Region'] },
  },
});

/** Intervals from Rate to Goal, one per State. */
export const INTERVALS = after(STATE_TABLE, {
  name: 'chartType.choose',
  input: { type: 'range', assignment: { labels: ['State'], values: ['Rate'], end: ['Goal'] } },
});

/** The states colored by Rate. */
export const REGIONS = after(STATE_TABLE, {
  name: 'chartType.choose',
  input: { type: 'choropleth', geography: 'us-states' },
});

/** A symbol per state, placed by latitude and longitude. */
export const SYMBOLS = after(STATE_TABLE, {
  name: 'chartType.choose',
  input: { type: 'symbolMap', geography: 'us-states' },
});

/** The bars' table with a filter and a sort in its recipe, whose ids are `new-1` and `new-2`. */
export const PREPARED = after(
  STATE_TABLE,
  {
    name: 'recipe.setFilter',
    input: { match: 'all', conditions: [{ column: 'Rate', op: 'gt', value: '3' }] },
  },
  { name: 'recipe.setSort', input: { by: [{ column: 'Rate', direction: 'descending' }] } },
);

/** Next year's figures for the same columns, as an import reads them. */
export const NEXT_ROWS = importDelimited(
  csvFormat(
    STATES.map((State, index) => ({
      State,
      Area: index % 2 ? 'West' : 'South',
      Rate: 8 + index,
      Goal: 9 + index,
      Lat: 30 + index,
      Lon: -90 - index,
    })),
  ),
  sequentialIds('next'),
);

/** One uploaded square named for each state. */
export const UPLOADED_SHAPES = {
  type: 'FeatureCollection',
  features: STATES.map((name, index) => {
    const [west, east] = [-90 + index, -89.5 + index];
    return {
      type: 'Feature',
      properties: { name, NAME: name.toUpperCase() },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [west, 30],
            [west, 31],
            [east, 31],
            [east, 30],
            [west, 30],
          ],
        ],
      },
    };
  }),
};
