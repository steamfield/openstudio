/**
 * Library title edit and delete refusals while another tab owns the chart's Web Lock, the
 * duplicate that lock does not block, and the owning tab's own delete, which its lock must not
 * block either.
 */

import { expect, onTestFinished, test } from 'vitest';
import { openStore } from '../store/open-store';
import { documentMenu, documentTrigger, SAMPLE_TITLE } from '../test/document-menu';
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
  return { studio, release, id: chart.id };
}

async function submitTitle(studio: Awaited<ReturnType<typeof renderStudio>>, title: string) {
  const dialog = studio.getByRole('dialog', { name: 'Edit chart title', exact: true });
  await dialog.getByRole('textbox', { name: 'Readers see this title', exact: true }).fill(title);
  await dialog.getByRole('button', { name: 'Save title', exact: true }).click();
  return dialog;
}

test('editing the title of a chart owned by another tab is refused with an explanation', async () => {
  const { studio } = await openLibraryWithLockedChart();
  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Edit chart title', exact: true }).click();

  const dialog = await submitTitle(studio, 'Blocked rename');

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(`Could not save the chart title. ${LOCKED_REASON}`);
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

test('duplicating a chart owned by another tab opens the copy and keeps the original', async () => {
  const { studio, id } = await openLibraryWithLockedChart();
  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();

  await expect.element(documentMenu(studio, `${SAMPLE_TITLE} copy`)).toBeVisible();
  expect(location.hash).toMatch(/^#\/chart\/[^/]+\/visualize\/refine$/);
  expect(location.hash).not.toContain(id);
  const { store } = await openStore();
  expect((await store.list()).map(({ title }) => title)).toEqual([SAMPLE_TITLE, SAMPLE_TITLE]);
});

test('editing the title and deleting succeed after the other tab releases its lock', async () => {
  const { studio, release } = await openLibraryWithLockedChart();
  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(`Could not delete the chart. ${LOCKED_REASON}`);

  await release();

  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Edit chart title', exact: true }).click();
  await submitTitle(studio, 'Renamed after unlock');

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

  await expect
    .element(studio.getByRole('heading', { name: 'Make your first chart', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true })).toBeVisible();
  const chartLink = studio.getByRole('link', { name: SAMPLE_TITLE, exact: true });
  await expect.element(chartLink).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(chartLink).toBeVisible();
});
