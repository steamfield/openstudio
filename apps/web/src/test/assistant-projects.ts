/** Generated assistant seeds, separate from the network helpers so only fixture users load Faker. */
import { type ChartOptions, chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';

/** Exact provider-tool columns, with only the rows needed to build grouped and stacked charts. */
export const assistantTable = dataTable(
  [
    { year: '2023-01-01', revenue: 575, company: 'Amazon' },
    { year: '2023-01-01', revenue: 383, company: 'Apple' },
    { year: '2024-01-01', revenue: 638, company: 'Amazon' },
    { year: '2024-01-01', revenue: 391, company: 'Apple' },
  ],
  { roles: { labels: ['year'], values: ['revenue'], groupBy: ['company'] } },
);

/** A generated chart whose column names match recorded assistant tool calls. */
export function assistantChart(options: ChartOptions = {}) {
  return chartProject('line', { table: assistantTable, refine: 0, ...options });
}
