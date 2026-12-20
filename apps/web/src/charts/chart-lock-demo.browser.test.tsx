/**
 * The demo's browser library and server library can hold charts with the same id, such as the
 * shared sample. A tab editing one never waits on, or takes over from, a tab editing the other.
 */
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, onTestFinished, test } from 'vitest';
import { openStore } from '../store/open-store';
import { saveStatus } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { demoMember } from '../test/demo';
import { renameDocument } from '../test/document-menu';
import { renderStudio } from '../test/studio';

const CHART_ID = 'shared-id';

/** Holds the lock a browser-library tab takes for the chart, before this tab scopes its names. */
async function holdBrowserLibraryLock() {
  const acquired = Promise.withResolvers<void>();
  const hold = Promise.withResolvers<void>();
  const done = navigator.locks.request(`openstudio.chart.${CHART_ID}`, () => {
    acquired.resolve();
    return hold.promise;
  });
  onTestFinished(async () => {
    hold.resolve();
    await done;
  });
  await acquired.promise;
}

test('a browser-library tab editing the same id does not make the server chart read-only', async () => {
  let member!: Awaited<ReturnType<typeof demoMember>>;
  const studio = await renderStudio({
    hash: `#/chart/${CHART_ID}/data`,
    empty: true,
    beforeMount: async () => {
      member = await demoMember();
      const { store } = await openStore();
      await store.put(chartFixture(CHART_ID));
      await holdBrowserLibraryLock();
    },
  });
  await renameDocument(studio, 'Edited on the server');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const { charts } = await member.listCharts();
  expect(charts.find((chart) => chart.id === CHART_ID)?.title).toBe('Edited on the server');
});

test('another tab on the server library still takes the chart over', async () => {
  const studio = await renderStudio({
    hash: `#/chart/${CHART_ID}/data`,
    empty: true,
    beforeMount: async () => {
      await demoMember();
      const { store } = await openStore();
      await store.put(chartFixture(CHART_ID));
    },
  });
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await holdChartLock(CHART_ID, true);
  await expect
    .element(studio.getByText('This chart is open in another tab.', { exact: true }))
    .toBeVisible();
});
