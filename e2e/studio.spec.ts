import { expect, test } from '@playwright/test';
import { chooseChartType, pickSuggestion, setColumn } from './support/chart-type';
import { editCell, expectCell } from './support/grid';
import { chooseSample, columnButton, importData, readAs } from './support/data';
import { bytesOf, textOf, throttle } from './support/fixtures';
import { inspector } from './support/sheet';
import { openEditor, paper, saveState } from './support/shell';
import { exportAs } from './support/publish';
import { goToTab } from './support/steps';

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
});

// Boundary: a real reload of the built app and a real SVG download.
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

// Boundary: a real PNG download, decoded in the page.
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
