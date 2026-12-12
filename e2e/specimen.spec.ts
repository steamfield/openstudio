import { expect, type Page, test } from '@playwright/test';

/** One component's block on the specimen page. */
function region(page: Page, name: string) {
  return page.getByRole('region', { name, exact: true });
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/specimen');
  await expect(page.getByRole('heading', { name: 'Primitives', level: 1 })).toBeVisible();
});

// Boundary: overflow measured in the built app's layout at the desktop viewport.
test('Tile grid: the built specimen fits the layout boundary on desktop', async ({ page }) => {
  const block = region(page, 'Tile grid');
  const groups = [
    ['Bars', ['Bar', 'Stacked bar', 'Grouped bar', 'Split bars', 'Lollipop', 'Dot plot', 'Range plot']],
    ['Columns', ['Column', 'Stacked column', 'Grouped column']],
    ['Lines and areas', ['Line', 'Area', 'Stacked area']],
    ['Parts of a whole', ['Pie', 'Donut', 'Election donut']],
    ['Distribution', ['Histogram']],
    ['Correlation', ['Scatter']],
    ['Tables and maps', ['Table', 'Choropleth map', 'Symbol map']],
  ] as const;
  await expect(block).toBeVisible();
  await expect(block.getByRole('grid')).toHaveCount(groups.length);
  for (const [name, tiles] of groups) {
    const grid = block.getByRole('grid', { name, exact: true });
    await expect(grid.getByRole('row')).toHaveCount(tiles.length);
    for (const tile of tiles) await expect(grid.getByRole('row', { name: tile, exact: true })).toBeVisible();
  }
  await expect(block.getByRole('row', { name: 'Scatter', exact: true })).toHaveAccessibleDescription('Needs two numeric columns');
  expect(await block.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
