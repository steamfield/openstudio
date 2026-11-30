import type { Page } from '@playwright/test';
import { choose } from './fixtures';
import { chartSurface } from './shell';
import { goToTab } from './steps';

/**
 * Table PNG export checks: the width the table is drawn at, decoding a downloaded PNG in the
 * page, and switching the table to one page of all its rows. Specs reach these only through here.
 */

/** What a decoded PNG shows: its size in pixels and how many distinct RGBA colors it holds. */
export interface DecodedPng {
  width: number;
  height: number;
  colors: number;
}

/** The width in CSS pixels of the element OpenChart draws the table into. */
export async function previewWidth(page: Page): Promise<number> {
  return chartSurface(page).evaluate((element) => element.clientWidth);
}

/**
 * Decodes `png` with the page's own image decoder and counts its distinct colors.
 * @throws When the bytes are not an image the browser can decode.
 */
export async function decodePng(page: Page, png: Buffer): Promise<DecodedPng> {
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The page gave no 2D canvas context to decode the PNG.');
    context.drawImage(image, 0, 0);
    const pixels = new Uint32Array(context.getImageData(0, 0, image.width, image.height).data.buffer);
    return { width: image.width, height: image.height, colors: new Set(pixels).size };
  }, png.toString('base64'));
}

/** Chooses "All rows" in Visualize, Refine's "Rows per page". */
export async function showAllRows(page: Page): Promise<void> {
  await goToTab(page, 'Refine');
  await choose(page, 'Rows per page', 'All rows');
}
