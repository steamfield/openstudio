import { expect, test } from '@playwright/test';
import { closeObservationDetails, noticeLiveRegion, observationDetails } from './support/canvas';
import {
  downloadOf,
  failStorageWrites,
  restoreStorageWrites,
  seedDraft,
} from './support/fixtures';
import { renameDocument } from './support/documentMenu';
import { chartSurface, dismissNotice, notice, openEditor, saveState } from './support/shell';

const DRAFT_KEY = 'openchart.studio.draft.v1';

// The scaffold's browser probe found no spec that validates but cannot draw:
// validateSpec catches every engine throw. The reducer tests cover renderFailed.
test.fixme('canvas: a render failure shows the notice and Undo last change restores the chart', () => {});

test('canvas: a failed save shows the not-saved notice with Download project as its action', async ({
  page,
}) => {
  await failStorageWrites(page, DRAFT_KEY);
  await openEditor(page);
  await renameDocument(page, 'Unsaved title');
  await expect(saveState(page)).toHaveText('Not saved');
  await expect(notice(page)).toContainText('Your changes are not saved in this browser');
  const download = await downloadOf(page, () =>
    notice(page).getByRole('button', { name: 'Download project', exact: true }).click(),
  );
  expect(download.suggestedFilename()).toBe('openchart.studio.json');
});

test('canvas: Download project stays on the failed-save notice after a later save works', async ({
  page,
}) => {
  await failStorageWrites(page, DRAFT_KEY);
  await openEditor(page);
  await renameDocument(page, 'Unsaved title');
  await expect(saveState(page)).toHaveText('Not saved');
  await restoreStorageWrites(page);
  await renameDocument(page, 'Saved title');
  await expect(saveState(page)).toHaveText('Saved');
  await expect(
    notice(page).getByRole('button', { name: 'Download project', exact: true }),
  ).toBeVisible();
});

test('canvas: the notice live region is mounted and empty before any notice', async ({ page }) => {
  await openEditor(page);
  await expect(notice(page)).toHaveCount(0);
  await expect(noticeLiveRegion(page)).toHaveCount(1);
  await expect(noticeLiveRegion(page)).toHaveText('');
});

test('canvas: the live region carries a notice and empties when it is dismissed', async ({
  page,
}) => {
  await openEditor(page);
  await seedDraft(page, '{ malformed draft');
  await page.reload();
  await expect(noticeLiveRegion(page)).toContainText('The saved draft could not be opened.');
  await dismissNotice(page);
  await expect(noticeLiveRegion(page)).toHaveCount(1);
  await expect(noticeLiveRegion(page)).toHaveText('');
});

test('canvas: observation details close with their Close button', async ({ page }) => {
  await openEditor(page);
  await chartSurface(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(observationDetails(page)).toContainText('Pinned evidence');
  await closeObservationDetails(page);
  await expect(observationDetails(page)).toContainText('Inspect the evidence');
});
