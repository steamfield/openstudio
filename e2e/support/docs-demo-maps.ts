/**
 * The maps walkthrough's checkpoints, reached through the editor's real controls. A map's
 * operations need the boundaries the editor loads, which the default seeding's Bun script has
 * none of, so every chapter seeds the table and replays the map steps its checkpoint has made.
 */
import { expect, type Page } from '@playwright/test';
import type { DemoChapter } from '../../apps/site/src/test/docs-demo-scripts';
import { MAPS_ID, MAPS_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { seedChapter } from './docs-demos';

const START_MODULE = 'docs-demos/make-the-chart/maps/maps-project';

/** Opens the editor in the state `chapter` starts in: the picker open, the map made, the place matched. */
export async function seedMapsChapter(page: Page, chapter: DemoChapter): Promise<void> {
  const { calls, ui = {} } = chapter.checkpoint;
  const start = { ...chapter, checkpoint: { calls: [], ui: { ...ui, tab: 'chart-type' } } };
  await seedChapter(page, { id: MAPS_ID, script: MAPS_SCRIPT, pasted: {}, startModule: START_MODULE }, start);
  const made = calls.some((call) => call.name === 'chartType.choose');
  if (made || ui.picker === 'open') {
    await page
      .getByRole('grid', { name: 'Tables and maps', exact: true })
      .getByRole('row', { name: 'Choropleth map', exact: true })
      .click();
    await expect(page.getByRole('dialog', { name: 'Choose a geography for the map' })).toBeVisible();
  }
  if (made) {
    await page.getByRole('button', { name: 'Use US states', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Choose a geography for the map' })).toBeHidden();
  }
  if (ui.tab !== 'refine') return;
  await page.getByRole('tab', { name: 'Refine', exact: true }).click();
  if (calls.some((call) => call.name === 'map.assignRegion'))
    await page.getByRole('button', { name: 'Use Pennsylvania', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Color/ })).toBeVisible();
}
