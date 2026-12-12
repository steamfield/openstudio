/** Specs and helpers shared by the Embed section's browser tests. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { renderStudio } from '../../test/studio';

export type Studio = Awaited<ReturnType<typeof renderStudio>>;

export const chart: ChartSpec = {
  mark: 'bar',
  animation: false,
  chrome: { title: 'Rates & growth' },
  data: [
    { Year: '2023', Rate: 2, Confidential: 'withheld-secret-123' },
    { Year: '2025', Rate: 4, Confidential: 'withheld-secret-456' },
  ],
  fields: { Year: { type: 'text' }, Rate: { type: 'number' }, Confidential: { type: 'text' } },
  encoding: { x: { field: 'Year', type: 'ordinal' }, y: { field: 'Rate', type: 'quantitative' } },
};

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
