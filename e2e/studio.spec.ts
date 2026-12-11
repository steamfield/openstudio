import { expect, type Page, test } from '@playwright/test';
import { chooseChartType, pickSuggestion, setColumn } from './support/chart-type';
import { editCell, expectCell } from './support/grid';
import {
  chooseSample,
  columnButton,
  importData,
  readAs,
  startImport,
  submitImport,
} from './support/data';
import {
  bytesOf,
  choose,
  closeDialog,
  textOf,
  throttle,
} from './support/fixtures';
import { inspector } from './support/sheet';
import {
  goToStep,
  openEditor,
  paper,
  previewThrough,
  replay,
  saveState,
  setPreviewWidth,
} from './support/shell';
import { exportAs } from './support/publish';
import { goToTab } from './support/steps';

/**
 * The chart's own SVG: the one holding the OpenChart drawing named for the chart. The role and
 * name match the keyboard reader too, so the tag narrows it to the drawing.
 */
function chartSvg(page: Page) {
  // The paper stays mounted, hidden, in the Data step, where specs still read the viewBox.
  return paper(page)
    .locator('svg')
    .filter({ has: page.getByRole('img', { name: /chart showing/, includeHidden: true }) });
}

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
});

test('imports, corrects data, recommends a chart, edits, undoes, reloads, and exports without JSON', { tag: '@local-store' }, async ({
  page,
}) => {
  await importData(page, 'country,value,code\nJapan,84.7,001\nBrazil,75.8,002');
  await expectCell(page, 'code', 1, '001');
  await readAs(page, 'value', 'Text');
  await expect(columnButton(page, 'value')).toHaveAccessibleName(/^value column, Text\b/);
  await readAs(page, 'value', 'Number');
  await editCell(page, 'value', 1, '85.1');
  await expectCell(page, 'value', 1, '85.1');
  await goToTab(page, 'Chart type');
  const panel = inspector(page);
  await chooseChartType(page, 'Column');
  await setColumn(page, 'Labels', 'country');
  await setColumn(page, 'Values', 'value');
  await pickSuggestion(page, 'Bar');
  await goToTab(page, 'Annotate');
  await panel
    .getByRole('textbox', { name: 'Title', exact: true })
    .fill('A considered comparison');
  await panel.getByRole('textbox', { name: 'Title', exact: true }).press('Tab');
  await expect(paper(page)).toContainText('A considered comparison');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(paper(page)).toContainText('What does your data show?');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(saveState(page)).toHaveText('Saved');
  await page.reload();
  await expect(paper(page)).toContainText('A considered comparison');
  const exported = await exportAs(page, 'svg');
  expect(await exported.failure()).toBeNull();
  const svg = await textOf(exported);
  expect(svg).toContain('A considered comparison');
  expect(svg).toContain('85.1');
  // The export embeds its fonts as base64, whose letters can spell NaN; check everything else.
  expect(svg.replace(/url\('data:[^']*'\)/g, '')).not.toContain('NaN');
});

test('invalid imports are actionable and do not replace the current document', async ({ page }) => {
  await startImport(page, 'value,value\n10,20');
  await submitImport(page);
  await expect(page.getByRole('alert')).toContainText('unique');
  await closeDialog(page);
  await expect(paper(page)).toContainText('Amazon pulls away');
  const malformed = JSON.stringify({
    mark: 'bar',
    data: [{ name: 'A', value: 1 }],
    encoding: {
      x: { field: 'name', type: 'nominal' },
      y: { field: 'value', type: 'quantitative' },
    },
    chrome: { title: { text: { bad: true } } },
  });
  await startImport(page, malformed);
  await submitImport(page);
  await expect(page.getByRole('alert')).toContainText('string text');
  await closeDialog(page);
  await expect(paper(page)).toContainText('Amazon pulls away');
});

test('reduced motion and resize round trips preserve the terminal chart', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const entrance = paper(page).locator('.oc-animate');
  await expect(entrance).toHaveCount(0);
  await replay(page);
  await expect(entrance.first()).toBeAttached();
  const svg = chartSvg(page);
  const before = await svg.getAttribute('viewBox');
  await setPreviewWidth(page, 320);
  await expect.poll(() => svg.getAttribute('viewBox')).not.toBeNull();
  await setPreviewWidth(page, 768);
  await expect(svg).toHaveAttribute('viewBox', before!);
  await expect(paper(page).locator('svg text').filter({ hasText: /^2024$/ })).toBeVisible();
});

test('data-view exports retain preview geometry', async ({ page }) => {
  const svg = chartSvg(page);
  const width = (await svg.getAttribute('viewBox'))!.split(' ')[2];
  await goToStep(page, 'Data');
  await editCell(page, 'revenue', 1, '281');
  await expect.poll(async () => (await svg.getAttribute('viewBox'))!.split(' ')[2]).toBe(width);
  expect(await textOf(await exportAs(page, 'svg'))).toContain(`viewBox="0 0 ${width} `);
  await previewThrough(page, '2021');
  const csv = await textOf(await exportAs(page, 'csv'));
  expect(csv).toContain('2024-01-01');
  expect(csv.trim().split('\n')).toHaveLength(31);
  await previewThrough(page, '2024');
  await goToStep(page, 'Data');
  await expectCell(page, 'revenue', 1, '281');
});

test('map PNG exports preserve the authored background and meaningful country details', async ({
  page,
}) => {
  await chooseSample(page, 'A geographic lens');
  await paper(page)
    .getByRole('listitem', { name: 'United States of America: $80,035', exact: true })
    .click();
  const details = page.getByRole('region', { name: 'Observation details' });
  await expect(details).toContainText('United States of America');
  await expect(details).toContainText('GDP per capita (USD)');
  const png = await bytesOf(await exportAs(page, 'png'));
  const pixel = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return Array.from(context.getImageData(1, 1, 1, 1).data);
  }, png.toString('base64'));
  expect(pixel).toEqual([255, 255, 255, 255]);
});
