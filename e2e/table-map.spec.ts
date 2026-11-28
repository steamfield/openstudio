import { expect, test } from '@playwright/test';
import { chooseSample } from './support/data';
import { choose, press } from './support/fixtures';
import { downloadProject } from './support/documentMenu';
import { inspector } from './support/sheet';
import { openEditor, paper } from './support/shell';
import { goToTab, openSection } from './support/steps';
import { columnSection, joinReport } from './support/table-map';

test.beforeEach(async ({ page }) => {
  await openEditor(page);
});

test('table: search, rows per page and phone layout change the table', async ({ page }) => {
  await chooseSample(page, 'The details matter');
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  await openSection(panel, 'Table columns & reading');
  const search = paper(page).getByRole('searchbox', { name: 'Search table' });
  const searchable = (await search.count()) > 0;
  await press(panel.getByRole('checkbox', { name: 'Let readers search', exact: true }));
  await expect(search).toHaveCount(searchable ? 0 : 1);
  await choose(panel, 'Rows per page', '5');
  await expect(paper(page).locator('tbody tr')).toHaveCount(5);
  await choose(panel, 'Phone layout', 'Cards');
  expect((await downloadProject(page)).spec.mobileLayout).toBe('cards');
});

test('table: a column section renames, reformats and moves its column', async ({ page }) => {
  await chooseSample(page, 'The details matter');
  await goToTab(page, 'Refine');
  const section = await columnSection(page, 'Price');
  await choose(section, 'Number format', 'Whole numbers');
  let spec = (await downloadProject(page)).spec;
  const index = spec.columns.findIndex((column: { key: string }) => column.key === 'price');
  expect(spec.columns[index].format).toBe(',.0f');
  await section.getByRole('button', { name: 'Move column earlier', exact: true }).click();
  spec = (await downloadProject(page)).spec;
  expect(spec.columns[index - 1].key).toBe('price');
  const heading = section.getByRole('textbox', { name: 'Column heading', exact: true });
  await heading.fill('Share price');
  await heading.press('Tab');
  await expect(paper(page)).toContainText('Share price');
});

test('map: the join report follows the feature identifier and zoom toggles', async ({ page }) => {
  await chooseSample(page, 'A geographic lens');
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  const report = joinReport(page);
  await expect(report).toContainText('30');
  await expect(report).not.toContainText('matched no geo feature');
  const identifier = panel.getByRole('textbox', { name: 'Feature identifier', exact: true });
  await identifier.fill('name');
  await identifier.press('Tab');
  await expect(report).toContainText('matched no geo feature');
  const before = (await downloadProject(page)).spec.geo.zoom;
  await press(panel.getByRole('checkbox', { name: 'Allow reader zoom & pan', exact: true }));
  expect((await downloadProject(page)).spec.geo.zoom).not.toEqual(before);
});
