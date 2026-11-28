import { expect, test } from '@playwright/test';
import { textOf, throttle } from './support/fixtures';
import {
  applyJsonDocument,
  downloadProject,
  goToStep,
  inspector,
  openEditor,
  paper,
  setChartEditing,
} from './support/shell';
import {
  chooseSample,
  exportAs,
  goToTab,
  importData,
  openSection,
  preparedHeader,
  preparedRows,
  showPreparedData,
} from './support/steps';

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
});

test('summaries retain source data, export/reopen, and compose into an annotated chart', async ({
  page,
}, info) => {
  await importData(
    page,
    'region,year,value\nNorth,2024,10\nNorth,2025,\nSouth,2024,20\nSouth,2025,40',
    { mode: 'new' },
  );
  await page.getByRole('combobox', { name: 'Summary', exact: true }).selectOption('mean');
  await page.getByLabel('Summarize field').selectOption('value');
  await page.getByRole('group', { name: 'Group by' }).getByLabel('region', { exact: true }).check();
  await page.getByRole('button', { name: 'Apply preparation' }).click();
  await showPreparedData(page);
  await expect(preparedRows(page)).toHaveText(['North10', 'South30']);
  await applyJsonDocument(page);
  const backup = await downloadProject(page);
  expect(backup.source).toHaveLength(4);
  expect(backup.preparation.summary.op).toBe('mean');
  await importData(page, JSON.stringify(backup), { mode: 'new' });
  await showPreparedData(page);
  await expect(preparedRows(page)).toHaveText(['North10', 'South30']);
  await goToTab(page, 'Chart type');
  const panel = inspector(page);
  await openSection(panel, 'Change composition');
  await panel.getByRole('combobox', { name: 'Composition', exact: true }).selectOption('bar');
  await panel.getByLabel('Horizontal field').selectOption('value');
  await panel.getByLabel('Vertical field').selectOption('region');
  await panel.getByRole('button', { name: 'Apply composition' }).click();
  await goToTab(page, 'Annotate');
  await openSection(panel, 'Annotations & reference lines');
  await panel.getByLabel('Reference axis').selectOption('x');
  await panel.getByLabel('X anchor').fill('20');
  await panel.getByLabel('Annotation text').fill('Target');
  await panel.getByRole('button', { name: 'Add annotation' }).click();
  await expect(paper(page)).toContainText('Target');
  expect(await textOf(await exportAs(page, 'svg'))).toContain('Target');
  const final = await downloadProject(page);
  expect(final.source).toHaveLength(4);
  expect(final.spec.data.map((row: { value: number }) => row.value)).toEqual([10, 30]);
  await page.screenshot({ path: info.outputPath('authored-comparison.png'), fullPage: true });
});

test('replacement data can remap columns while retaining design and undoing the transaction', async ({
  page,
}) => {
  await importData(page, 'region,value\nA,10\nB,30', { mode: 'new' });
  await goToTab(page, 'Annotate');
  const panel = inspector(page);
  await panel.getByRole('textbox', { name: 'Headline', exact: true }).fill('A reusable comparison');
  await panel.getByRole('textbox', { name: 'Headline', exact: true }).press('Tab');
  await importData(page, 'area,amount\nC,70\nD,90', {
    mode: 'replace',
    mapping: { region: 'area', value: 'amount' },
  });
  await expect(page.getByLabel('region, row 1', { exact: true })).toHaveValue('C');
  let backup = await downloadProject(page);
  expect(backup.spec.chrome.title).toBe('A reusable comparison');
  expect(backup.spec.type).toBe('table');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByLabel('region, row 1', { exact: true })).toHaveValue('A');
  backup = await downloadProject(page);
  expect(backup.source.map((row: { value: number }) => row.value)).toEqual([10, 30]);
});

test('phone inspector preserves unfinished composition and annotation choices', async ({
  page,
}) => {
  const panel = inspector(page);
  await goToTab(page, 'Chart type');
  await openSection(panel, 'Change composition');
  await panel.getByRole('combobox', { name: 'Composition', exact: true }).selectOption('point');
  await panel.getByLabel('Horizontal field').selectOption('revenue');
  await goToTab(page, 'Annotate');
  await openSection(panel, 'Annotations & reference lines');
  await panel.getByLabel('Y anchor').fill('300');
  await panel.getByLabel('Annotation text').fill('Unfinished annotation');
  await goToStep(page, 'Data');
  await goToStep(page, 'Visualize');
  await goToTab(page, 'Chart type');
  await openSection(panel, 'Change composition');
  await expect(panel.getByRole('combobox', { name: 'Composition', exact: true })).toHaveValue(
    'point',
  );
  await expect(panel.getByLabel('Horizontal field')).toHaveValue('revenue');
  await goToTab(page, 'Annotate');
  await openSection(panel, 'Annotations & reference lines');
  await expect(panel.getByLabel('Y anchor')).toHaveValue('300');
  await expect(panel.getByLabel('Annotation text')).toHaveValue('Unfinished annotation');
  await goToStep(page, 'Data');
  await page.getByLabel('Filter field').selectOption('company');
  await importData(page, 'region,value\nNew,10', { mode: 'new' });
  await expect(page.getByLabel('Filter field')).toHaveValue('');
});

test('prepared tables align sparse JSON rows and counts discard percentage formatting', async ({
  page,
}, info) => {
  await importData(
    page,
    JSON.stringify({
      type: 'table',
      data: [
        { name: 'A', value: 0.2 },
        { value: 0.3, name: 'A', note: 'estimate' },
        { name: 'B', note: 'missing' },
      ],
      fields: { value: { type: 'number', unit: '%', representation: 'proportion' } },
      columns: [{ key: 'name' }, { key: 'value', format: '.1%' }],
      pagination: true,
    }),
    { mode: 'new' },
  );
  await showPreparedData(page);
  await expect(preparedHeader(page)).toHaveText('namevaluenote');
  await expect(preparedRows(page)).toHaveText(['A0.2—', 'A0.3estimate', 'B—missing']);
  await page.getByRole('combobox', { name: 'Summary', exact: true }).selectOption('count');
  await page.getByRole('group', { name: 'Group by' }).getByLabel('name', { exact: true }).check();
  await page.getByRole('button', { name: 'Apply preparation' }).click();
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  await expect(panel.getByLabel('Rows per page')).toHaveValue('25');
  await expect(panel.getByLabel('Phone layout')).toHaveValue('cards');
  await expect(paper(page)).toContainText('Row count');
  await expect(paper(page)).not.toContainText('%');
  await page.screenshot({ path: info.outputPath('count-table.png'), fullPage: true });
  await goToStep(page, 'Data');
  await page.getByRole('button', { name: 'Restore all source rows' }).click();
  const backup = await downloadProject(page);
  expect(backup.spec.columns).toHaveLength(2);
  expect(backup.spec.columns[1].format).toBe('.1%');
});

test('map palette controls change actual fills and keep missing-data hatches valid during updates', async ({
  page,
}, info) => {
  await chooseSample(page, 'A geographic lens');
  const country = paper(page).locator('.oc-map-feature[data-feature-id="840"]');
  const before = await country.getAttribute('fill');
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  await panel.getByRole('combobox', { name: 'Map palette', exact: true }).selectOption('teal');
  await panel.getByRole('combobox', { name: 'Number format', exact: true }).selectOption('$,.0f');
  const invalidPaint = await paper(page).evaluate(async (chart) => {
    const failures: string[] = [];
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame);
      for (const mark of chart.querySelectorAll('.oc-map-feature[data-nodata]')) {
        const fill = mark.getAttribute('fill') ?? '';
        const id = /^url\(#(.+)\)$/.exec(fill)?.[1];
        if (!id || !document.getElementById(id)) failures.push(fill);
      }
    }
    return failures;
  });
  expect(invalidPaint).toEqual([]);
  await expect(country).not.toHaveAttribute('fill', before!);
  const labels = await paper(page)
    .locator('svg text')
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => /^\$[\d,]+$/.test(node.textContent ?? ''))
        .map((node) => ({
          text: node.textContent,
          left: node.getBoundingClientRect().left,
          right: node.getBoundingClientRect().right,
          top: node.getBoundingClientRect().top,
        })),
    );
  expect(labels.length).toBeGreaterThan(0);
  for (let i = 1; i < labels.length; i++)
    if (Math.abs(labels[i].top - labels[i - 1].top) < 1)
      expect(labels[i].left).toBeGreaterThan(labels[i - 1].right);
  await page.screenshot({ path: info.outputPath('authored-map.png'), fullPage: true });
});

test('table search keeps keyboard focus after filtering changes the preview height', async ({
  page,
}) => {
  await chooseSample(page, 'The details matter');
  const search = paper(page).getByRole('searchbox', { name: 'Search table' });
  await search.fill('MSFT');
  await expect(paper(page).locator('tbody tr')).toHaveCount(1);
  // The table's ResizeObserver follows the debounced search render by 100 ms.
  await page.waitForTimeout(250);
  await expect(search).toBeFocused();
  await search.press('Backspace');
  await expect(search).toHaveValue('MSF');
});

test('suggestions use authored transform outputs and preserve the source on recovery', async ({
  page,
}) => {
  const source = [
    { region: 'North', value: 10 },
    { region: 'North', value: 30 },
    { region: 'South', value: 50 },
  ];
  const transform = [
    { aggregate: [{ field: 'value', op: 'mean', as: 'average' }], groupby: ['region'] },
  ];
  await importData(
    page,
    JSON.stringify({
      mark: 'bar',
      data: source,
      transform,
      encoding: {
        x: { field: 'region', type: 'nominal' },
        y: { field: 'average', type: 'quantitative' },
      },
    }),
    { mode: 'new' },
  );
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  await expect(panel.getByRole('combobox', { name: 'Y axis', exact: true })).toHaveValue('average');
  await goToTab(page, 'Chart type');
  await panel.getByRole('combobox', { name: 'Categories', exact: true }).selectOption('region');
  await panel.getByRole('combobox', { name: 'Measure', exact: true }).selectOption('average');
  await panel.getByRole('button', { name: 'Use this composition' }).first().click();
  let backup = await downloadProject(page);
  expect(backup.source).toEqual(source);
  expect(backup.spec.transform).toEqual(transform);
  expect(backup.spec.encoding.x.field).toBe('average');
  await importData(page, JSON.stringify(backup), { mode: 'new' });
  await goToStep(page, 'Visualize');
  await expect(paper(page).getByLabel('North: 20', { exact: true })).toBeVisible();
  backup = await downloadProject(page);
  expect(backup.source).toEqual(source);
  expect(backup.spec.transform).toEqual(transform);
});

test('removing a series grouping requires an explicit data decision', async ({ page }) => {
  await goToTab(page, 'Refine');
  const panel = inspector(page);
  await openSection(panel, 'Series, labels & small multiples');
  await panel.getByRole('combobox', { name: 'Color by', exact: true }).selectOption('');
  await expect(panel.getByRole('alert')).toContainText('filter or summarize');
  await expect(panel.getByRole('combobox', { name: 'Color by', exact: true })).toHaveValue(
    'company',
  );
  const backup = await downloadProject(page);
  expect(backup.spec.encoding.color.field).toBe('company');
});

test('direct chart editing commits transactions, supports undo, and v9 controls validate cleanly', async ({
  page,
}) => {
  await setChartEditing(page, true);
  const title = paper(page)
    .locator('svg [data-chrome-key="title"] tspan, svg [data-chrome-key="title"]')
    .first();
  await title.click();
  await title.dblclick();
  const editor = paper(page).locator('textarea');
  await expect(editor).toBeVisible();
  await editor.fill('Edited headline');
  await editor.press('Enter');
  await expect(paper(page)).toContainText('Edited headline');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(paper(page)).toContainText('Amazon pulls away');
  await setChartEditing(page, false);
  await goToTab(page, 'Layout');
  const panel = inspector(page);
  await panel.getByLabel('Motion').selectOption('default');
  await goToTab(page, 'Refine');
  await openSection(panel, 'Series, labels & small multiples');
  await panel.getByLabel('Endpoint labels').selectOption('off');
  await expect(page.getByRole('alert')).toHaveCount(0);
  const backup = await downloadProject(page);
  expect(backup.spec.animation).toBe(true);
  expect(backup.spec.endpointLabels).toEqual({ format: '$,.0f', show: false });
});
