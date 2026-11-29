/** Two-tab Web Locks and BroadcastChannel coordination across desktop and WebKit. */

import { expect, test } from '@playwright/test';
import { libraryChart, openLibrary } from './support/library';
import {
  applyJsonTitle,
  commitRenameWithoutSaveWait,
  expectChartOwner,
  expectChartTitle,
  expectChartViewer,
  openChartInNewTab,
  pauseTimers,
  storedChart,
  takeOverChart,
} from './support/tabs';

const SAMPLE_TITLE = 'Amazon pulls away from its peers';

test('closing the owning tab promotes a waiting viewer tab at once', async ({ context }, info) => {
  test.skip(
    !['studio-desktop', 'studio-webkit'].includes(info.project.name),
    'Runs on desktop and WebKit',
  );

  const ownerTab = await context.newPage();
  await openLibrary(ownerTab);
  await libraryChart(ownerTab, SAMPLE_TITLE).click();
  await expectChartOwner(ownerTab);

  const viewerTab = await openChartInNewTab(context, ownerTab.url());
  await expectChartViewer(viewerTab);

  await ownerTab.close();
  await expectChartOwner(viewerTab);
});

test('Take over flushes a pending edit from the owner, loads it in the taker, and makes the old owner read-only', async ({
  context,
}, info) => {
  test.skip(
    !['studio-desktop', 'studio-webkit'].includes(info.project.name),
    'Runs on desktop and WebKit',
  );

  const ownerTab = await context.newPage();
  await openLibrary(ownerTab);
  await libraryChart(ownerTab, SAMPLE_TITLE).click();
  await expectChartOwner(ownerTab);

  const viewerTab = await openChartInNewTab(context, ownerTab.url());
  await expectChartViewer(viewerTab);

  // With the owner's timers paused its autosave never fires, so only the flush can save the rename.
  await pauseTimers(ownerTab);
  await commitRenameWithoutSaveWait(ownerTab, 'Flushed before take over');
  expect(await storedChart(ownerTab)).toMatchObject({ title: SAMPLE_TITLE });
  await takeOverChart(viewerTab);

  await expectChartOwner(viewerTab);
  await expectChartTitle(viewerTab, 'Flushed before take over');
  await expectChartViewer(ownerTab);
  const flushed = await storedChart(viewerTab);
  expect(flushed.title).toBe('Flushed before take over');

  // The old owner's edit is refused, and nothing it had scheduled writes once its timers run.
  const dialog = await applyJsonTitle(ownerTab, 'Written by the old owner');
  await expect(dialog.getByRole('alert')).toHaveText(
    'This chart is open in another tab. Take over to edit here.',
  );
  await ownerTab.clock.runFor(1_000);
  await viewerTab.reload();
  await expectChartOwner(viewerTab);
  await expectChartTitle(viewerTab, 'Flushed before take over');
  expect(await storedChart(viewerTab)).toEqual(flushed);
});
