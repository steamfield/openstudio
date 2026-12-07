/** On-demand captures of the built editor. No writes happen in the default e2e run. */
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import { createLibraryChart, openLibrary } from './library';
import { saveState } from './shell';

export const CAPTURE_TITLE = 'Library visits in Cedar County';
export const CAPTURE_DATA =
  'Branch,Visits,Note\nCentral,12400,Main library\nEast,8300,Renovated in May\nWest,6700,Sunday opening';
export const CAPTURE_ROWS = [
  { Branch: 'Central', Visits: 12400, Note: 'Main library' },
  { Branch: 'East', Visits: 8300, Note: 'Renovated in May' },
  { Branch: 'West', Visits: 6700, Note: 'Sunday opening' },
];

/** Fixed clock keeps edited-time labels, backup names and charts stable across regeneration. */
export async function captureChart(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-06T12:00:00Z'));
  await openLibrary(page);
  await createLibraryChart(page, CAPTURE_TITLE, CAPTURE_DATA);
  await expect(saveState(page)).toHaveText('Saved');
}

/** Save a light viewport or a padded crop around named controls. */
export async function capture(
  page: Page,
  slug: string,
  name: string,
  regions: Locator[] = [],
): Promise<void> {
  if (!process.env.DOCS_CAPTURES) throw new Error('Run captures with bun run docs:captures.');
  const folder = path.resolve(
    import.meta.dirname,
    '../../apps/site/src/assets/docs-captures',
    slug,
  );
  await mkdir(folder, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.mouse.move(0, 0);
  const boxes = await Promise.all(
    regions.map(async (region) => {
      await expect(region).toBeVisible();
      await expect(region).toBeInViewport({ ratio: 1 });
      const box = await region.boundingBox();
      if (!box) throw new Error(`Cannot capture ${await region.ariaSnapshot()}`);
      return box;
    }),
  );
  const left = Math.max(0, Math.floor(Math.min(...boxes.map((box) => box.x)) - 24));
  const top = Math.max(0, Math.floor(Math.min(...boxes.map((box) => box.y)) - 24));
  const right = Math.min(1280, Math.ceil(Math.max(...boxes.map((box) => box.x + box.width)) + 24));
  const bottom = Math.min(900, Math.ceil(Math.max(...boxes.map((box) => box.y + box.height)) + 24));
  const clip = boxes.length
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : undefined;
  // Light only: the editor's chrome stays light until its dark mode ships (apps/web/src/styles/tokens.css).
  const file = path.join(folder, `${name}.png`);
  await page.screenshot({ path: file, clip, animations: 'disabled', caret: 'hide' });
  const { format, width, height } = await sharp(await readFile(file)).metadata();
  expect({ format, width, height }).toEqual({
    format: 'png',
    width: clip?.width ?? 1280,
    height: clip?.height ?? 900,
  });
}

/** An honest listing of the downloaded ZIP, not an editor screen or a simulated file manager. */
export async function embedFileListing(
  page: Page,
  archive: string,
  entries: string[],
): Promise<void> {
  await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8">
    <title>Downloaded embed folder</title>
    <style>
      body { margin: 40px; color: #171717; background: white; font: 16px/1.5 system-ui, sans-serif; }
      main { width: max-content; max-width: 100%; }
      h1 { margin: 0 0 8px; font-size: 24px; font-weight: 600; }
      p { margin: 0 0 20px; }
      ul { margin: 0; padding: 0; list-style: none; font: 14px/1.6 monospace; }
    </style>
    <main><h1>Downloaded embed folder</h1><p></p><ul aria-label="Files in the downloaded ZIP"></ul></main>
  </html>`);
  await page.evaluate(
    ({ archive, entries }) => {
      const description = document.querySelector('p');
      const list = document.querySelector('ul');
      if (!description || !list) throw new Error('The ZIP listing page is incomplete.');
      description.textContent = `Files extracted from ${archive}`;
      for (const entry of entries) {
        const item = document.createElement('li');
        item.textContent = entry;
        list.append(item);
      }
    },
    { archive, entries },
  );
  await expect(page.getByRole('list').getByRole('listitem')).toHaveText(entries);
}

/** The full visible data, without the generated identity column, as a project download exposes it. */
export function sourceRows(project: Record<string, unknown>): unknown[] {
  if (!Array.isArray(project.source)) throw new Error('The downloaded project has no source rows.');
  return project.source.map(({ Branch, Visits, Note }: Record<string, unknown>) => ({
    Branch,
    Visits,
    Note,
  }));
}
