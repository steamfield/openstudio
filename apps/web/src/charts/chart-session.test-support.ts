/** Shared chart fixtures for the chart session tests. */
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import type { ChartStore } from '@openstudio/library/types';
import type { OpenedChart } from './chart-session';

export const id = 'chart-1';

export async function readyChart(store: ChartStore = createMemoryStore()) {
  const project = titledChart('First chart');
  const meta = await store.put(chartFixture(id, { title: 'First chart' }));
  const opened: Extract<OpenedChart, { status: 'ready' }> = {
    status: 'ready',
    id,
    project,
    revision: meta.revision,
  };
  return { store, opened, meta };
}
