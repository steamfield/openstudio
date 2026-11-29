/** Two-tab Web Locks and BroadcastChannel coordination across desktop and WebKit. */

import { test } from '@playwright/test';
import { libraryChart, openLibrary } from './support/library';
import {
  commitRenameWithoutSaveWait,
  expectChartOwner,
  expectChartTitle,
  expectChartViewer,
  openChartInNewTab,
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

  // Commit a rename inside the 350 ms autosave debounce window, then take over right away.
  await commitRenameWithoutSaveWait(ownerTab, 'Flushed before take over');
  await takeOverChart(viewerTab);

  await expectChartOwner(viewerTab);
  await expectChartTitle(viewerTab, 'Flushed before take over');
  await expectChartViewer(ownerTab);

  // Confirm the old owner stopped autosaving and the taker's reload keeps the flushed title.
  await viewerTab.reload();
  await expectChartOwner(viewerTab);
  await expectChartTitle(viewerTab, 'Flushed before take over');
});
