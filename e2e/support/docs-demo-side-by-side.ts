/**
 * Side-by-side captures for the docs demo drift check: the editor at a chapter's checkpoint next to
 * the built docs site's walkthrough panel. Used only when `DOCS_DRIFT_CAPTURES=1`.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { demoEntries } from '../../apps/site/src/test/docs-demo-scripts';
import type { DriftDemo } from './docs-demos';

/** The built docs site's origin, set by the root Playwright config. */
function siteOrigin(): string {
  const origin = process.env.STUDIO_SITE_ORIGIN;
  if (!origin)
    throw new Error('STUDIO_SITE_ORIGIN is not set; run the drift check through playwright.config.ts.');
  return origin;
}

/**
 * The walkthrough's panel on the built docs page after pressing chapter `index`'s step button, as PNG.
 * @throws When the page, the walkthrough group, the step or the panel is missing, naming the demo and chapter.
 */
async function captureDemoPanel(page: Page, demo: DriftDemo, index: number): Promise<Buffer> {
  const failure = (missing: string, cause?: unknown) =>
    new Error(`${demo.id}, chapter ${index + 1}: the docs site capture failed, ${missing}.`, { cause });
  const entry = demoEntries.find((candidate) => candidate.id === demo.id);
  if (!entry) throw failure('the demo is not registered');
  const { title } = await entry.meta();
  const response = await page.goto(`${siteOrigin()}/${demo.id}/`);
  if (!response?.ok())
    throw failure(`the page /${demo.id}/ answered ${response?.status() ?? 'nothing'}`);
  const caption = demo.script[index].caption;
  const group = page.getByRole('group', { name: `Walkthrough: ${title}`, exact: true });
  const step = group.getByRole('button', { name: caption, exact: true });
  try {
    await step.click();
    await expect(step).toHaveAttribute('aria-current', 'step');
  } catch (error) {
    throw failure(`no step button "${caption}" in the group "Walkthrough: ${title}"`, error);
  }
  // The panel is a layout cell with no role or name, so the crop uses its class.
  try {
    return await group.locator('.walkthrough-panel').screenshot();
  } catch (error) {
    throw failure('the walkthrough panel was not found', error);
  }
}

/** Puts two PNGs in one image, labeled Editor and Demo, in a throwaway page. */
async function composeSideBySide(page: Page, editor: Buffer, demoPanel: Buffer): Promise<Buffer> {
  const figure = (label: string, png: Buffer) =>
    `<figure style="margin:0"><figcaption style="font:600 16px sans-serif;margin-bottom:8px">${label}</figcaption><img src="data:image/png;base64,${png.toString('base64')}"></figure>`;
  await page.setContent(
    `<body style="margin:16px;background:#fff"><div style="display:flex;gap:24px;align-items:flex-start">${figure('Editor', editor)}${figure('Demo', demoPanel)}</div></body>`,
  );
  await expect(page.locator('img')).toHaveCount(2);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  return page.screenshot({ fullPage: true });
}

/**
 * Saves the editor and the docs demo side by side at the checkpoint to
 * `<project outputDir>/docs-demo-drift/<demo>/<chapter>.png`; returns the path.
 * @throws When the demo side cannot be captured, naming the demo, the chapter and what was missing.
 */
export async function captureSideBySide(page: Page, demo: DriftDemo, index: number): Promise<string> {
  const folder = path.join(test.info().project.outputDir, 'docs-demo-drift', demo.id);
  await mkdir(folder, { recursive: true });
  const editor = await page.screenshot();
  const scratch = await page.context().newPage();
  try {
    const demoPanel = await captureDemoPanel(scratch, demo, index);
    const file = path.join(folder, `${index + 1}.png`);
    await writeFile(file, await composeSideBySide(scratch, editor, demoPanel));
    return file;
  } finally {
    await scratch.close();
  }
}
