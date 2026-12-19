import { importBackupFiles } from './support/backup';
import { downloadProject } from './support/documentMenu';
import { openFirstRun } from './support/library';
import { expect, type Page, test } from '@playwright/test';
import { bytesOf } from './support/fixtures';
import { inspector } from './support/sheet';
import { openEditor, saveState } from './support/shell';
import {
  createSize,
  decodePngs,
  downloadSocial,
  notePositions,
  previewSize,
  previewSocial,
  publishSocial,
  setSizeChecked,
  setTitle,
  sizeRow,
  zipEntries,
} from './support/social';
import { goToTab } from './support/steps';

test.beforeEach(async ({ page }) => {
  await openEditor(page);
});

// Boundary: a real ZIP download, unpacked in Node and each PNG decoded by the browser.
test('checked social sizes download as one ZIP of PNGs at each size’s exact pixels', async ({
  page,
}) => {
  await setTitle(page, 'Revenue climbs: 2025');
  await publishSocial(page);
  await setSizeChecked(page, 'Instagram portrait', true);
  await setSizeChecked(page, 'LinkedIn landscape', true);
  await setSizeChecked(page, 'TikTok vertical', true);
  const download = await downloadSocial(page, 'Download ZIP');
  expect(await download.failure()).toBeNull();
  expect(download.suggestedFilename()).toBe('revenue-climbs-2025--social.zip');
  const decoded = await decodePngs(page, await zipEntries(download));
  // Catalog order, whatever order the sizes were checked in.
  expect(decoded).toEqual([
    {
      name: 'revenue-climbs-2025--instagram-portrait--1080x1350.png',
      width: 1080,
      height: 1350,
    },
    {
      name: 'revenue-climbs-2025--linkedin-landscape--1200x628.png',
      width: 1200,
      height: 628,
    },
    { name: 'revenue-climbs-2025--tiktok-vertical--720x1280.png', width: 720, height: 1280 },
  ]);
});

// Boundary: a real single-file download, decoded by the browser.
test('one checked social size downloads a bare PNG named for the chart and size', async ({
  page,
}) => {
  await setTitle(page, 'Revenue climbs');
  await publishSocial(page);
  await setSizeChecked(page, 'Instagram portrait', false);
  await setSizeChecked(page, 'Reddit landscape', true);
  const download = await downloadSocial(page, 'Download PNG');
  expect(await download.failure()).toBeNull();
  const decoded = await decodePngs(page, [
    [download.suggestedFilename(), new Uint8Array(await bytesOf(download))],
  ]);
  expect(decoded).toEqual([
    { name: 'revenue-climbs--reddit-landscape--1440x1080.png', width: 1440, height: 1080 },
  ]);
});

// Boundary: a real reload (the size list lives in browser storage) and a real download.
test('a named custom size survives a reload and downloads at its own pixels', async ({ page }) => {
  await setTitle(page, 'Revenue climbs');
  await previewSocial(page);
  await createSize(page, { name: 'Weekend newsletter', width: 1000, height: 800 });
  await expect(page.getByText('1000 by 800 px', { exact: false })).toBeVisible();
  await expect(saveState(page)).toHaveText('Saved');
  await page.reload();
  await publishSocial(page);
  await expect(sizeRow(page, 'Weekend newsletter')).toContainText('1000 by 800 · Global');
  await setSizeChecked(page, 'Instagram portrait', false);
  await setSizeChecked(page, 'Weekend newsletter', true);
  const download = await downloadSocial(page, 'Download PNG');
  const decoded = await decodePngs(page, [
    [download.suggestedFilename(), new Uint8Array(await bytesOf(download))],
  ]);
  expect(decoded).toEqual([
    { name: 'revenue-climbs--weekend-newsletter--1000x800.png', width: 1000, height: 800 },
  ]);
});

// Boundary: a real reload; the note's placement for one size is read back from the saved chart.
test('a note moved for one size keeps its placement after a reload and only for that size', async ({
  page,
}) => {
  await addPeak(page);
  await previewSocial(page);
  await previewSize(page, 'Instagram portrait');
  const label = page.getByRole('button', { name: 'Move label Peak note', exact: true });
  await expect(notePositions(page).getByText('From Global', { exact: true })).toBeVisible();
  await label.focus();
  await label.press('Shift+ArrowRight');
  await label.press('Shift+ArrowDown');
  const placement = notePositions(page).getByText(/^This size · X -?\d+ · Y -?\d+$/);
  await expect(placement).toBeVisible();
  const saved = await placement.innerText();
  await expect(saveState(page)).toHaveText('Saved');

  await page.reload();
  await publishSocial(page);
  await expect(sizeRow(page, 'Instagram portrait')).toContainText('1080 by 1350 · 1 adjustment');
  await expect(sizeRow(page, 'LinkedIn landscape')).toContainText('1200 by 628 · Global');
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();
  await previewSize(page, 'Instagram portrait');
  await expect(notePositions(page).getByText(saved, { exact: true })).toBeVisible();
  await previewSize(page, 'LinkedIn landscape');
  await expect(notePositions(page).getByText('From Global', { exact: true })).toBeVisible();
});

async function addPeak(page: Page) {
  await goToTab(page, 'Annotate');
  const panel = inspector(page);
  await panel.getByRole('button', { name: 'Add with values', exact: true }).click();
  await panel.getByRole('textbox', { name: 'Anchor year', exact: true }).fill('2021-01-01');
  await panel.getByRole('textbox', { name: 'Anchor revenue', exact: true }).fill('470');
  await panel.getByRole('textbox', { name: 'Text', exact: true }).fill('Peak note');
  await panel.getByRole('button', { name: 'Add note', exact: true }).click();
}

// Boundary: a downloaded project imported into a different browser profile with no personal sizes.
test('a portable size and its dragged label travel to a new browser', async ({
  page,
  browser,
  baseURL,
}) => {
  await setTitle(page, 'Quarterly revenue');
  await addPeak(page);
  await previewSocial(page);
  await createSize(page, { name: 'Weekend newsletter', width: 1000, height: 800 });
  const label = page.getByRole('button', { name: 'Move label Peak note', exact: true });
  await expect(label).toBeVisible();
  const box = await label.boundingBox();
  if (!box) throw new Error('No label to move.');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 35, y - 20, { steps: 5 });
  await page.mouse.up();
  const position = notePositions(page).getByText(/^This size · X -?\d+ · Y -?\d+$/);
  await expect(position).toBeVisible();
  const saved = await position.innerText();
  const project = await downloadProject(page);
  expect(project.version).toBe(5);
  const recipient = await browser.newPage({ baseURL });
  try {
    await openFirstRun(recipient);
    await importBackupFiles(recipient, [
      {
        name: 'quarterly.studio.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(project)),
      },
    ]);
    await recipient.getByRole('link', { name: 'Quarterly revenue', exact: true }).click();
    await previewSocial(recipient);
    await previewSize(recipient, 'Weekend newsletter');
    await expect(notePositions(recipient).getByText(saved, { exact: true })).toBeVisible();
    await expect(recipient.getByRole('button', { name: 'Save to my sizes' })).toBeVisible();
    await publishSocial(recipient);
    const file = await downloadSocial(recipient, 'Download PNG');
    expect(
      await decodePngs(recipient, [
        [file.suggestedFilename(), new Uint8Array(await bytesOf(file))],
      ]),
    ).toEqual([
      { name: 'quarterly-revenue--weekend-newsletter--1000x800.png', width: 1000, height: 800 },
    ]);
  } finally {
    await recipient.close();
  }
});
