/**
 * Library rename and delete refusals while another tab owns the chart's Web Lock, and the
 * owning tab's own delete, which its lock must not block.
 */

import { expect, onTestFinished, test } from 'vitest';
import { documentTrigger, SAMPLE_TITLE } from '../editor/document-menu.browser';
import { openStore } from '../store/open-store';
import { renderStudio } from '../test/studio';

const LOCKED_REASON = 'This chart is open in another tab. Close it there first.';

async function holdChartLock(id: string): Promise<() => Promise<void>> {
  const acquired = Promise.withResolvers<void>();
  const hold = Promise.withResolvers<void>();
  const done = navigator.locks
    .request(`openstudio.chart.${id}`, () => {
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

async function openLibraryWithLockedChart() {
  const studio = await renderStudio({ hash: '#/new' });
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  const release = await holdChartLock(chart.id);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.element(studio.getByRole('link', { name: SAMPLE_TITLE, exact: true })).toBeVisible();
  return { studio, release };
}

test('renaming a chart owned by another tab is refused with an explanation', async () => {
  const { studio } = await openLibraryWithLockedChart();
  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Rename', exact: true }).click();

  const dialog = studio.getByRole('dialog', { name: 'Rename chart', exact: true });
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Blocked rename');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(`Could not rename the chart. ${LOCKED_REASON}`);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(studio.getByRole('link', { name: SAMPLE_TITLE, exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'Blocked rename', exact: true }))
    .not.toBeInTheDocument();
});

test('deleting a chart owned by another tab is refused with an explanation', async () => {
  const { studio } = await openLibraryWithLockedChart();
  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();

  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(`Could not delete the chart. ${LOCKED_REASON}`);
  await expect.element(studio.getByRole('link', { name: SAMPLE_TITLE, exact: true })).toBeVisible();
});

test('renaming and deleting succeed after the other tab releases its lock', async () => {
  const { studio, release } = await openLibraryWithLockedChart();
  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(`Could not delete the chart. ${LOCKED_REASON}`);

  await release();

  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Rename', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Rename chart', exact: true });
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Renamed after unlock');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();

  await expect
    .element(studio.getByRole('link', { name: 'Renamed after unlock', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }))
    .not.toBeInTheDocument();

  await studio
    .getByRole('button', { name: 'Actions for Renamed after unlock', exact: true })
    .click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect
    .element(studio.getByRole('link', { name: 'Renamed after unlock', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByText('Deleted Renamed after unlock.', { exact: true }))
    .toBeVisible();
});

test('the tab that owns a chart deletes it from the document menu and can undo', async () => {
  const studio = await renderStudio();
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  // The delete must run while this tab holds the chart's lock, or it proves nothing.
  await expect
    .poll(async () => (await navigator.locks.query()).held?.map(({ name }) => name))
    .toContain(`openstudio.chart.${chart.id}`);

  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Delete chart', exact: true }).click();

  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  await expect.element(studio.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true })).toBeVisible();
  const chartLink = studio.getByRole('link', { name: SAMPLE_TITLE, exact: true });
  await expect.element(chartLink).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(chartLink).toBeVisible();
});
