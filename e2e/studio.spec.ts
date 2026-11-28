import { expect, type Page, test } from '@playwright/test';
import {
  bytesOf,
  closeDialog,
  failStorageWrites,
  frames,
  seedDraft,
  storedDraft,
  textOf,
  throttle,
} from './support/fixtures';
import {
  chartSurface,
  downloadRecoveryDraft,
  goToStep,
  inspector,
  notice,
  openEditor,
  paper,
  previewThrough,
  reopenDraft,
  saveState,
  setPreviewWidth,
} from './support/shell';
import {
  chooseSample,
  exportAs,
  goToTab,
  importData,
  startImport,
  submitImport,
} from './support/steps';

async function expectNotice(page: Page, text: string) {
  await expect(notice(page)).toBeVisible();
  await expect(notice(page)).toContainText(text);
}

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
});

test('all eight compositions render within the viewport and keep stable height', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const patterns = [
    'Change over time',
    'A clear comparison',
    'Parts of the whole',
    'Spread & outliers',
    'Before & after',
    'A geographic lens',
    'The details matter',
    'Build a narrative',
  ];
  for (const [index, name] of patterns.entries()) {
    await chooseSample(page, name);
    const chart = paper(page);
    await expect(chart).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect
      .poll(async () => chart.evaluate((el) => el.getBoundingClientRect().height))
      .toBeGreaterThan(200);
    // The renderer removes its entrance state after the finite settling window.
    // Do not await every document Animation.finished: Chromium can suspend those
    // promises for sparklines inside closed mobile-table details.
    await expect(chart.locator('.oc-animate')).toHaveCount(0);
    await frames(page, 2);
    const height = await chart.evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeLessThan(1800);
    await frames(page, 8);
    expect(
      Math.abs((await chart.evaluate((el) => el.getBoundingClientRect().height)) - height),
    ).toBeLessThan(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
    if (index === 2)
      await expect(chart.locator('svg text').filter({ hasText: /^2022$/ })).toBeVisible();
    if (index === 5) await expect(chart.locator('.oc-map-feature').first()).toBeVisible();
    if (index === 0)
      await expect(chart.locator('svg text').filter({ hasText: /^2024$/ })).toBeVisible();
    await page.screenshot({
      path: info.outputPath(`composition-${index + 1}.png`),
      fullPage: true,
    });
  }
  expect(errors).toEqual([]);
});

test('imports, corrects data, recommends a chart, edits, undoes, reloads, and exports without JSON', async ({
  page,
}) => {
  await importData(page, 'country,value,code\nJapan,84.7,001\nBrazil,75.8,002');
  await expect(page.getByLabel('code, row 1')).toHaveValue('001');
  await page.getByLabel('Type of value').selectOption('text');
  await expect(page.getByLabel('Type of value')).toHaveValue('text');
  await page.getByLabel('Type of value').selectOption('number');
  await page.getByLabel('value, row 1').fill('85.1');
  await page.getByLabel('value, row 1').press('Tab');
  await expect(page.getByLabel('value, row 1')).toHaveValue('85.1');
  await goToTab(page, 'Chart type');
  const panel = inspector(page);
  await panel
    .getByRole('combobox', { name: 'Categories', exact: true })
    .selectOption('country');
  await panel.getByRole('combobox', { name: 'Measure', exact: true }).selectOption('value');
  await panel
    .getByRole('article')
    .filter({ hasText: 'Compare on a shared baseline' })
    .getByRole('button', { name: 'Use this composition' })
    .click();
  await goToTab(page, 'Annotate');
  await panel
    .getByRole('textbox', { name: 'Headline', exact: true })
    .fill('A considered comparison');
  await panel.getByRole('textbox', { name: 'Headline', exact: true }).press('Tab');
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
  expect(svg).not.toContain('NaN');
});

test('invalid imports are actionable and do not replace the current document', async ({ page }) => {
  await startImport(page, 'value,value\n10,20');
  await submitImport(page);
  await expect(page.getByRole('alert')).toContainText('unique');
  await closeDialog(page);
  await expect(paper(page)).toContainText('Amazon pulls away');
});

test('keyboard inspection pins exact source values and Escape dismisses them', async ({ page }) => {
  const chart = chartSurface(page);
  await chart.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const details = page.getByRole('region', { name: 'Observation details' });
  await expect(details).toContainText('Pinned evidence');
  await expect(details).toContainText('280');
  await expect(details).toContainText('Amazon');
  await page.keyboard.press('Escape');
  await expect(details).toContainText('Inspect the evidence');
});

test('reduced motion and resize round trips preserve the terminal chart', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: /Replay/ }).click();
  const svg = paper(page).locator('svg.oc-chart');
  const before = await svg.getAttribute('viewBox');
  await setPreviewWidth(page, 320);
  await expect.poll(() => svg.getAttribute('viewBox')).not.toBeNull();
  await setPreviewWidth(page, 768);
  await expect(svg).toHaveAttribute('viewBox', before!);
  await expect(paper(page).locator('svg text').filter({ hasText: /^2024$/ })).toBeVisible();
});

test('mobile inspector choices survive dismissal and data-view exports retain preview geometry', async ({
  page,
}) => {
  await goToTab(page, 'Chart type');
  const panel = inspector(page);
  await panel
    .getByRole('combobox', { name: 'What do you want to show?' })
    .selectOption('change');
  await panel.getByRole('combobox', { name: 'Date', exact: true }).selectOption('year');
  await goToStep(page, 'Data');
  await goToStep(page, 'Visualize');
  await expect(panel.getByRole('combobox', { name: 'Date', exact: true })).toHaveValue('year');
  const svg = paper(page).locator('svg.oc-chart');
  const width = (await svg.getAttribute('viewBox'))!.split(' ')[2];
  await goToStep(page, 'Data');
  await page.getByLabel('revenue, row 1', { exact: true }).fill('281');
  await page.getByLabel('revenue, row 1', { exact: true }).press('Tab');
  await expect.poll(async () => (await svg.getAttribute('viewBox'))!.split(' ')[2]).toBe(width);
  expect(await textOf(await exportAs(page, 'svg'))).toContain(`viewBox="0 0 ${width} `);
  await previewThrough(page, '2021');
  const csv = await textOf(await exportAs(page, 'csv'));
  expect(csv).toContain('2024-01-01');
  expect(csv.trim().split('\n')).toHaveLength(31);
  await previewThrough(page, '2024');
  await goToStep(page, 'Data');
  await expect(page.getByLabel('revenue, row 1', { exact: true })).toHaveValue('281');
});

test('table pins never display stale evidence after corrections or imports', async ({ page }) => {
  await chooseSample(page, 'The details matter');
  const chart = paper(page);
  const details = page.getByRole('region', { name: 'Observation details' });
  await expect(chart.locator('table')).toBeVisible();
  await expect(chart.locator('.oc-animate')).toHaveCount(0);
  const more = chart.locator('summary').first();
  if (page.viewportSize()!.width < 600) {
    await expect(more).toBeVisible();
    // Resize can rebuild priority details. Measure both boxes atomically and
    // retry missing controls rather than dereferencing a detached element.
    await expect
      .poll(() =>
        chart.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          const control = element.querySelector('summary')?.getBoundingClientRect();
          return !!control && control.width > 0 && control.right <= bounds.right;
        }),
      )
      .toBe(true);
    await more.click();
    await expect(chart.locator('details[open]')).toContainText('Company');
    await more.click();
  }
  await chart.getByText('MSFT', { exact: true }).first().click();
  await expect(details).toContainText('Pinned evidence');
  await goToStep(page, 'Data');
  await page.getByLabel('price, row 2', { exact: true }).fill('1');
  await page.getByLabel('price, row 2', { exact: true }).press('Tab');
  await goToStep(page, 'Visualize');
  await expect(details).not.toContainText('378.91');
  await expect(details).toContainText('Inspect the evidence');
  await chart.getByText('MSFT', { exact: true }).first().click();
  await expect(details).toContainText('Pinned evidence');
  await importData(page, 'name,value\nNew row,7');
  await goToStep(page, 'Visualize');
  await expect(details).not.toContainText('MSFT');
});

test('malformed chrome imports and saved drafts are recoverable', async ({ page }) => {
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
  await seedDraft(page, malformed);
  await page.reload();
  await expectNotice(page, 'The saved draft could not be opened.');
  await expect(paper(page)).toContainText('Amazon pulls away');
  expect(await storedDraft(page)).toBe(malformed);
  await importData(page, 'name,value\nRecovered,1');
  await expect(page.getByLabel('name, row 1', { exact: true })).toHaveValue('Recovered');
  await expect(saveState(page)).toHaveText('Saved');
  expect(await downloadRecoveryDraft(page)).toBe(malformed);
  await page.reload();
  await goToStep(page, 'Data');
  await expect(page.getByLabel('name, row 1', { exact: true })).toHaveValue('Recovered');
  expect(await downloadRecoveryDraft(page)).toBe(malformed);
});

test('failed recovery preservation keeps the original through edits and reloads', async ({ page }) => {
  const raw = '  { unreadable original draft\n';
  await seedDraft(page, raw);
  await failStorageWrites(page, 'openchart.studio.draft.v1.recovery.');
  await page.reload();
  await expectNotice(page, 'This browser could not preserve a recovery copy.');
  await reopenDraft(page);
  await expectNotice(page, 'This browser could not preserve a recovery copy.');
  await importData(page, 'name,value\nNew work,2');
  await expect(page.getByLabel('name, row 1', { exact: true })).toHaveValue('New work');
  // Page-hide flushes must use the same protection as the debounced autosave.
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expectNotice(page, 'Automatic saving is disabled to protect the original draft.');
  expect(await storedDraft(page)).toBe(raw);
  expect(await downloadRecoveryDraft(page)).toBe(raw);
  await page.reload();
  await expectNotice(page, 'This browser could not preserve a recovery copy.');
  expect(await storedDraft(page)).toBe(raw);
  expect(await downloadRecoveryDraft(page)).toBe(raw);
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
