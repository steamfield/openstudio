/** Viewer mode when another tab holds the open chart's Web Lock. */

import { expect, onTestFinished, test } from 'vitest';
import { openStore } from '../store/open-store';
import { renderStudio } from '../test/studio';
import { renameDocument, SAMPLE_TITLE } from './document-menu.browser';
import { parseAppRoute } from './routes';

const READ_ONLY_NOTICE = 'This chart is open in another tab.';

async function holdChartLock(id: string, steal = false): Promise<() => Promise<void>> {
  const acquired = Promise.withResolvers<void>();
  const hold = Promise.withResolvers<void>();
  const done = navigator.locks
    .request(`openstudio.chart.${id}`, steal ? { steal: true } : {}, () => {
      acquired.resolve();
      return hold.promise;
    })
    .catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      throw error;
    });
  await acquired.promise;
  const release = async () => {
    hold.resolve();
    await done;
  };
  onTestFinished(release);
  return release;
}

test('a chart locked by another tab opens read-only with Take over primary and inert editing regions', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const newChart = studio.getByRole('link', { name: 'New chart', exact: true });
  await expect.element(newChart).toBeVisible();
  const primaryFill = getComputedStyle(await newChart.findElement()).backgroundColor;

  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  await holdChartLock(chart.id);

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .toBeVisible();

  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();
  const takeOver = studio.getByRole('button', { name: 'Take over', exact: true });
  await expect.element(takeOver).toBeVisible();
  await expect
    .poll(async () => getComputedStyle(await takeOver.findElement()).backgroundColor)
    .toBe(primaryFill);

  const inspector = await studio
    .getByRole('complementary', { name: 'Inspector', includeHidden: true })
    .findElement();
  expect(inspector.closest('[inert]')).not.toBeNull();

  const replay = await studio
    .getByRole('button', { name: 'Replay', exact: true, includeHidden: true })
    .findElement();
  expect(replay.closest('[inert]')).not.toBeNull();

  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  const dataRegion = await studio
    .getByRole('region', { name: 'Data', exact: true, includeHidden: true })
    .findElement();
  expect(dataRegion.closest('[inert]')).not.toBeNull();
});

test('Cmd/Ctrl+Z does nothing while the chart is in viewer mode', async () => {
  const studio = await renderStudio();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected the seeded chart to be open.');

  await renameDocument(studio, 'Edited before lock loss');
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);

  await holdChartLock(route.id, true);
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();

  await studio.userEvent.keyboard('{Control>}z{/Control}');
  await expect
    .element(studio.getByRole('button', { name: 'Edited before lock loss, document menu' }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .not.toBeInTheDocument();
});
