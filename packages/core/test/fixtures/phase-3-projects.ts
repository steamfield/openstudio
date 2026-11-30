import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { newProject, prepareProject } from '../../core/project';
import type { RecipeStep } from '../../core/recipe/types';

/** A line chart with visible roles and an extra field for testing field changes. */
export const rates = {
  mark: 'line',
  data: [
    { Year: '2023-01-01', Rate: 0.2, Revenue: 20, Region: 'North', Company: 'Acme' },
    { Year: '2024-01-01', Rate: 0.3, Revenue: 30, Region: 'South', Company: 'Acme' },
    { Year: '2025-01-01', Rate: 0.4, Revenue: 40, Region: 'North', Company: 'Beta' },
  ],
  encoding: {
    x: { field: 'Year', type: 'temporal', axis: false },
    y: { field: 'Rate', type: 'quantitative', axis: { title: 'Rate' } },
    color: { field: 'Company', type: 'nominal' },
  },
  chrome: { title: 'Rates by year', byline: 'Riley' },
} satisfies ChartSpec;

/** A table with two columns so the Rate column can be moved earlier. */
export const ratesTable: TableSpec = {
  type: 'table',
  data: rates.data,
  columns: [{ key: 'Year' }, { key: 'Rate', sortable: false }],
  search: false,
};

/** The project used to check that Publish exports the same filtered rows it describes. */
export function filteredPublication() {
  const spec: ChartSpec = {
    mark: 'line',
    data: [
      { Year: '2023', Rate: 0.2, Region: 'North', Note: 'Estimate', _rowId: 'row-a' },
      { Year: '2024', Rate: 0.9, Region: 'South', Note: 'Private', _rowId: 'row-b' },
      { Year: '2025', Rate: 0.3, Region: 'North', Note: 'Final', _rowId: 'row-c' },
    ],
    encoding: {
      key: { field: '_rowId', type: 'nominal' },
      x: { field: 'Year', type: 'ordinal' },
      y: { field: 'Rate', type: 'quantitative' },
    },
    fields: { _rowId: { role: 'identity', type: 'text' } },
  };
  const filter: RecipeStep = {
    id: 'north',
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column: 'Region', op: 'equals', value: 'North' }],
  };
  return prepareProject(newProject(spec), [filter]);
}
