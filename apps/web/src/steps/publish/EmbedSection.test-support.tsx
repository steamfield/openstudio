/** Specs and helpers shared by the Embed section's browser tests. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import type { renderStudio } from '../../test/studio';
import { generatedChart } from '../steps.test-support';

export type Studio = Awaited<ReturnType<typeof renderStudio>>;

export const chart: ChartSpec = generatedChart('table', {
  table: dataTable(
    [
      { Year: '2023', Rate: 2, Confidential: 'withheld-secret-123' },
      { Year: '2025', Rate: 4, Confidential: 'withheld-secret-456' },
    ],
    { roles: { labels: ['Year'], values: ['Rate'] } },
  ),
  refine: 0,
  title: 'Rates & growth',
  edits: [
    { name: 'data.setColumnType', input: { column: 'Year', type: 'text' } },
    {
      name: 'chartType.choose',
      input: { type: 'column', assignment: { labels: ['Year'], values: ['Rate'] } },
    },
    { name: 'layout.setMotion', input: { choice: 'off' } },
  ],
});

// Expected publication output stays explicit so stripping confidential fields cannot define its own oracle.
export const publicChart: ChartSpec = {
  ...chart,
  data: [
    { Year: '2023', Rate: 2 },
    { Year: '2025', Rate: 4 },
  ],
  fields: { Year: { type: 'text' }, Rate: { type: 'number' } },
};

export function embed(studio: Studio) {
  return studio.getByRole('group', { name: 'Embed', exact: true });
}

export function download(studio: Studio) {
  return embed(studio).getByRole('button', { name: 'Download embed', exact: true });
}
