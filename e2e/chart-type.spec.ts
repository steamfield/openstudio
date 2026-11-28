import { expect, test } from '@playwright/test';
import { chartTypeTile, galleryGroups, pickChartType, pickSuggestion } from './support/chart-type';
import { importData } from './support/data';
import { choose } from './support/fixtures';
import { downloadProject } from './support/documentMenu';
import { inspector } from './support/sheet';
import { openEditor } from './support/shell';
import { goToTab } from './support/steps';

const GROUPS: [string, string[]][] = [
  ['Bars and columns', ['Bars', 'Lollipop', 'Interval']],
  ['Lines and areas', ['Lines', 'Area']],
  ['Distribution', ['Histogram']],
  ['Correlation', ['Scatter']],
  ['Tables and maps', ['Table']],
];

function markOf(spec: { mark?: string | { type: string } }): string | undefined {
  return typeof spec.mark === 'string' ? spec.mark : spec.mark?.type;
}

test.beforeEach(async ({ page }) => {
  await openEditor(page);
  await goToTab(page, 'Chart type');
});

test('chart type: every composition is a tile in its group and the current type is pressed', async ({
  page,
}) => {
  expect(await galleryGroups(page)).toEqual(GROUPS.map(([name]) => name));
  for (const [name, tiles] of GROUPS) {
    const group = inspector(page).getByRole('group', { name, exact: true });
    for (const tile of tiles)
      await expect(group.getByRole('button', { name: tile, exact: true })).toBeVisible();
  }
  await expect(chartTypeTile(page, 'Lines')).toHaveAttribute('aria-pressed', 'true');
  await expect(chartTypeTile(page, 'Area')).toHaveAttribute('aria-pressed', 'false');
});

test('chart type: tiles the data cannot support are dimmed with the reason', async ({ page }) => {
  const scatter = chartTypeTile(page, 'Scatter');
  await expect(scatter).toHaveAccessibleDescription(/Needs two numeric columns/);
  await scatter.click({ force: true });
  await expect(chartTypeTile(page, 'Lines')).toHaveAttribute('aria-pressed', 'true');
  expect(markOf((await downloadProject(page)).spec)).toBe('line');
});

test('chart type: suggestions are the first row and pressing one applies it', async ({ page }) => {
  const panel = inspector(page);
  const suggestions = panel.getByRole('group', { name: 'Suggested for your data', exact: true });
  const firstGallery = panel.getByRole('group', { name: GROUPS[0][0], exact: true });
  const suggestionsTop = (await suggestions.boundingBox())?.y ?? Number.POSITIVE_INFINITY;
  const galleryTop = (await firstGallery.boundingBox())?.y ?? 0;
  expect(suggestionsTop).toBeLessThan(galleryTop);
  const before = (await downloadProject(page)).spec;
  await choose(panel, 'What do you want to show?', 'Change over time');
  await choose(panel, 'Date', 'year');
  await choose(panel, 'Measure', 'revenue');
  await choose(panel, 'Series (optional)', 'company');
  await pickSuggestion(page, 'Give every series its own space');
  const after = (await downloadProject(page)).spec;
  expect(after.encoding).not.toEqual(before.encoding);
  expect(after.chrome).toEqual(before.chrome);
});

test('chart type: pressing a tile switches the chart, keeps title and data, and Undo restores it', async ({
  page,
}) => {
  const before = (await downloadProject(page)).spec;
  await pickChartType(page, 'Area');
  const after = (await downloadProject(page)).spec;
  expect(markOf(after)).toBe('area');
  expect(after.chrome.title).toBe(before.chrome.title);
  expect(after.data).toEqual(before.data);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(chartTypeTile(page, 'Lines')).toHaveAttribute('aria-pressed', 'true');
  expect(markOf((await downloadProject(page)).spec)).toBe('line');
});

test('chart type: a tile that cannot use the chosen fields explains why', async ({ page }) => {
  const panel = inspector(page);
  await choose(panel, 'Horizontal field', 'company');
  await choose(panel, 'Vertical field', 'company');
  await chartTypeTile(page, 'Bars').click();
  await expect(panel.getByRole('alert')).toBeVisible();
  await expect(chartTypeTile(page, 'Bars')).toHaveAttribute('aria-pressed', 'false');
  expect(markOf((await downloadProject(page)).spec)).toBe('line');
});

test('chart type: Apply composition re-applies the current type with new fields', async ({
  page,
}) => {
  await importData(page, 'region,value,other\nA,10,5\nB,30,7', { mode: 'new' });
  await goToTab(page, 'Chart type');
  await pickChartType(page, 'Bars');
  const panel = inspector(page);
  await choose(panel, 'Vertical field', 'other');
  await panel.getByRole('button', { name: 'Apply composition', exact: true }).click();
  const spec = (await downloadProject(page)).spec;
  expect(markOf(spec)).toBe('bar');
  expect(JSON.stringify(spec.encoding)).toContain('"other"');
  await expect(chartTypeTile(page, 'Bars')).toHaveAttribute('aria-pressed', 'true');
});
