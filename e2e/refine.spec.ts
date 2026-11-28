import { expect, test } from '@playwright/test';
import { chooseSample } from './support/data';
import { choose, press } from './support/fixtures';
import { seriesColor } from './support/refine';
import { downloadProject } from './support/documentMenu';
import { inspector } from './support/sheet';
import { openEditor, paper } from './support/shell';
import { goToTab, openSection, sectionTitles } from './support/steps';

test.beforeEach(async ({ page }) => {
  await openEditor(page);
  await goToTab(page, 'Refine');
});

test('refine: sections follow the RFC order', async ({ page }) => {
  expect(await sectionTitles(inspector(page))).toEqual([
    'Horizontal axis',
    'Vertical axis',
    'Colors',
    'Labels',
    'Lines',
  ]);
  await chooseSample(page, 'A clear comparison');
  await goToTab(page, 'Refine');
  expect(await sectionTitles(inspector(page))).toEqual([
    'Horizontal axis',
    'Vertical axis',
    'Colors',
    'Labels',
    'Bars',
    'Sorting',
  ]);
});

test('refine: axis title, Show axis and Zero baseline change the chart', async ({ page }) => {
  const panel = inspector(page);
  await openSection(panel, 'Vertical axis');
  const title = panel.getByRole('textbox', { name: 'Y axis title', exact: true });
  await title.fill('Revenue in billions');
  await title.press('Tab');
  await expect(paper(page)).toContainText('Revenue in billions');
  await choose(panel, 'Zero baseline', 'Include zero');
  let spec = (await downloadProject(page)).spec;
  expect(spec.encoding.y.scale.zero).toBe(true);
  // Both axis sections have a "Show axis"; the vertical one is the second.
  await press(panel.getByRole('checkbox', { name: 'Show axis', exact: true }).last());
  spec = (await downloadProject(page)).spec;
  expect(spec.encoding.y.axis).toBe(false);
  await expect(paper(page)).not.toContainText('Revenue in billions');
});

test('refine: a typed series hex is one undoable edit', async ({ page }) => {
  await openSection(inspector(page), 'Colors');
  const hex = seriesColor(page, 'Amazon');
  const original = await hex.inputValue();
  await hex.fill('#882244');
  await hex.press('Enter');
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(seriesColor(page, 'Amazon')).toHaveValue(original);
});

test('refine: data labels and small multiples change the chart', async ({ page }) => {
  await chooseSample(page, 'A clear comparison');
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  await openSection(panel, 'Labels');
  await choose(panel, 'Data labels', 'Hidden');
  expect((await downloadProject(page)).spec.labels).toBe(false);
  await chooseSample(page, 'Change over time');
  await goToTab(page, 'Refine');
  await openSection(panel, 'Lines');
  await choose(panel, 'Small multiples', 'company');
  expect((await downloadProject(page)).spec.encoding.facet?.field).toBe('company');
});

test('refine: category order sorts the bars', async ({ page }) => {
  await chooseSample(page, 'A clear comparison');
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  await openSection(panel, 'Sorting');
  const spec = (await downloadProject(page)).spec;
  const nominal = spec.encoding.x.type === 'nominal' ? 'X' : 'Y';
  await choose(panel, `${nominal} category order`, 'Descending');
  const sorted = (await downloadProject(page)).spec;
  expect(sorted.encoding[nominal.toLowerCase()].sort).toBe('descending');
});
