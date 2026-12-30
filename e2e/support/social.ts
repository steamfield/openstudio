import { type Download, expect, type Locator, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { RENDERED_DOWNLOAD } from '../../apps/web/src/test/document-menu';
import { bytesOf, choose, downloadOf } from './fixtures';
import { goToStep } from './shell';
import { inspector } from './sheet';
import { goToTab } from './steps';

/**
 * Social sizes: the mode switch, the Publish checklist and its download, the size dialog, and
 * decoding what the browser saved. Specs reach the social controls only through here.
 */

/** One decoded PNG: its file name and the pixel size the browser decoded. */
export interface DecodedPng {
  name: string;
  width: number;
  height: number;
}

/** Sets the chart title from Annotate, so the downloads are named after it. */
export async function setTitle(page: Page, title: string): Promise<void> {
  await goToTab(page, 'Annotate');
  const field = inspector(page).getByRole('textbox', { name: 'Title', exact: true });
  await field.fill(title);
  await field.press('Tab');
}

/** Turns on Social in the canvas toolbar's radiogroup "Preview mode". */
export async function previewSocial(page: Page): Promise<void> {
  await expect(page.getByRole('radiogroup', { name: 'Preview mode' })).toBeVisible();
  await choose(page, 'Preview mode', 'Social');
}

/** Goes to Publish and picks "Social sizes" in radiogroup "Image output". */
export async function publishSocial(page: Page): Promise<void> {
  await goToStep(page, 'Publish');
  await choose(page, 'Image output', 'Social sizes');
}

/** Visualize's group "Note positions": each note's placement for the size in view. */
export function notePositions(page: Page): Locator {
  return inspector(page).getByRole('group', { name: /^Note positions\b/ });
}

/** The Publish checklist row for the size named `name`. */
export function sizeRow(page: Page, name: string): Locator {
  return page
    .getByRole('listitem')
    .filter({ has: page.getByRole('checkbox', { name, exact: true }) });
}

/** Checks or unchecks the size named `name` in Publish by its visible label. */
export async function setSizeChecked(page: Page, name: string, checked: boolean): Promise<void> {
  const box = page.getByRole('checkbox', { name, exact: true });
  if ((await box.isChecked()) !== checked)
    await sizeRow(page, name).getByText(name, { exact: true }).click();
  if (checked) await expect(box).toBeChecked();
  else await expect(box).not.toBeChecked();
}

/** Presses Publish's social download button (named for one PNG or a ZIP) and returns the download. */
export async function downloadSocial(
  page: Page,
  label: 'Download PNG' | 'Download ZIP',
): Promise<Download> {
  const button = page.getByRole('button', { name: label, exact: true });
  // The size in view renders as an image before its download is offered.
  await expect(button).toBeEnabled(RENDERED_DOWNLOAD);
  return downloadOf(page, () => button.click());
}

/** The entries of a downloaded ZIP, by file name, in archive order. */
export async function zipEntries(download: Download): Promise<[string, Uint8Array][]> {
  return Object.entries(unzipSync(new Uint8Array(await bytesOf(download))));
}

/** Decodes each PNG in the page's own image decoder and reports its pixel size. */
export async function decodePngs(
  page: Page,
  files: readonly (readonly [string, Uint8Array])[],
): Promise<DecodedPng[]> {
  const encoded = files.map(([name, bytes]) => ({
    name,
    base64: Buffer.from(bytes).toString('base64'),
  }));
  return page.evaluate(
    (list) =>
      Promise.all(
        list.map(async ({ name, base64 }) => {
          const image = new Image();
          image.src = `data:image/png;base64,${base64}`;
          await image.decode();
          return { name, width: image.naturalWidth, height: image.naturalHeight };
        }),
      ),
    encoded,
  );
}

/** Creates a personal size with the toolbar's "New size" dialog; the new size comes into view. */
export async function createSize(
  page: Page,
  size: { name: string; width: number; height: number },
): Promise<void> {
  await page.getByRole('button', { name: 'New size', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'New size' });
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(size.name);
  await dialog.getByRole('textbox', { name: 'Width', exact: true }).fill(String(size.width));
  await dialog.getByRole('textbox', { name: 'Height', exact: true }).fill(String(size.height));
  await dialog.getByRole('button', { name: 'Save size', exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Picks `name` in the toolbar's "Preview size" select. */
export async function previewSize(page: Page, name: string): Promise<void> {
  await choose(page, 'Preview size', name);
}
