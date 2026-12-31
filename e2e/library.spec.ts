import { expect, type Page, test } from '@playwright/test';
import { v1Fixture } from '@openstudio/core/test/fixtures/v1-fixtures';
import { downloadProject } from './support/documentMenu';
import { seedLegacyDraft, storedDraft } from './support/fixtures';
import { cell, expectCell } from './support/grid';
import {
  backdateLibraryChart,
  chooseLibraryAction,
  createLibraryChart,
  createSampleChart,
  libraryChart,
  libraryEditedTime,
  openExamples,
  openFirstRun,
  openLibrary,
  renameOpenChart,
  SAMPLE_TITLE,
} from './support/library';
import { goToStep } from './support/shell';

const ROWS = [
  ['Japan and Brazil', [['Japan', '84.7'], ['Brazil', '75.8']]],
  ['Canada and Mexico', [['Canada', '12.5'], ['Mexico', '24.1']]],
] as const;

async function expectRows(page: Page, rows: readonly (readonly [string, string])[]) {
  await goToStep(page, 'Data');
  for (const [index, [country, value]] of rows.entries()) {
    await expectCell(page, 'country', index + 1, country);
    await expectCell(page, 'value', index + 1, value);
  }
  await expect(cell(page, 'country', 3)).toHaveCount(0);
}

// Boundary: a second page load. A fresh library has no saved chart and keeps a sample copy out of All charts.
test('a fresh library opens on first-run intake and a sample copy stays under Examples after a reload', async ({ page }) => {
  await openFirstRun(page);
  await expect(page.getByRole('heading', { name: 'All charts', exact: true })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Public data', exact: true })).toBeVisible();
  await page
    .getByRole('list', { name: 'Examples', exact: true })
    .getByRole('button', { name: 'Change over time', exact: true })
    .click();
  await expect(page.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` })).toBeVisible();
  await page.reload();
  await openFirstRun(page);
  await openExamples(page);
  await expect(libraryChart(page, SAMPLE_TITLE)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Charts', exact: true }).getByRole('link')).toHaveText([SAMPLE_TITLE]);
});

test('the filtered library toolbar fits one row at the minimum editor width', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await createLibraryChart(page, 'Prices', 'year,cost\n2024,5\n2025,6');
  await openLibrary(page);
  const toolbar = page.getByRole('toolbar', { name: 'Find charts' });
  const search = toolbar.getByRole('textbox', { name: 'Search charts' });
  await search.fill('rent');
  await expect(toolbar.getByText('0 of 1 charts')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const views = toolbar.getByRole('radiogroup', { name: 'View' });
  async function expectOneRow() {
    await expect(views).toBeInViewport({ ratio: 1 });
    const bottom = await search.evaluate((field) => field.getBoundingClientRect().bottom);
    expect(await views.evaluate((group) => group.getBoundingClientRect().top)).toBeLessThan(bottom);
  }
  await expectOneRow();
  await views.getByTitle('Grid', { exact: true }).click();
  await expect(toolbar.getByRole('button', { name: 'Sort: Best match' })).toBeVisible();
  await expectOneRow();
});

test('two new charts reopen after a real reload with independent data and fresh history', async ({ page }) => {
  for (const [index, [title, rows]] of ROWS.entries()) {
    if (index === 0) await openFirstRun(page);
    else await openLibrary(page);
    await createLibraryChart(page, title, `country,value\n${rows.map((row) => row.join(',')).join('\n')}`);
    await expectRows(page, rows);
  }
  await openLibrary(page);
  await page.reload();
  for (const [title, rows] of ROWS) {
    await libraryChart(page, title).click();
    await expectRows(page, rows);
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
    await openLibrary(page);
  }
  for (const [title] of ROWS) await expect(libraryChart(page, title)).toBeVisible();
  await expect(libraryChart(page, SAMPLE_TITLE)).toHaveCount(0);
});

test('a v1 draft upgrades once and a damaged legacy recovery survives a real reload', async ({ page }) => {
  const title = 'Legacy revenue draft';
  const legacy = v1Fixture('line').value;
  const raw = JSON.stringify({ ...legacy, spec: { ...legacy.spec, chrome: { ...legacy.spec.chrome, title } } });
  const damaged = '  { unreadable original draft\n';
  const recoveryKey = 'openchart.studio.draft.v1.recovery.123.a';
  await seedLegacyDraft(page, raw);
  await page.addInitScript(([key, value]) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
  }, [recoveryKey, damaged]);
  await openLibrary(page);
  const original = libraryChart(page, title);
  const problem = page.getByText("This chart's file is damaged and cannot be opened here.", { exact: true });
  await expect(original).toHaveCount(1);
  await expect(original).toHaveAttribute('href', '#/chart/legacy-draft/visualize/refine');
  await expect(problem).toHaveCount(1);
  await expect(page.getByText('2 charts, 1 damaged', { exact: true })).toBeVisible();
  await original.click();
  await expect(page.getByRole('button', { name: `${title}, document menu` })).toBeVisible();
  expect((await downloadProject(page)).version).toBe(2);
  await openLibrary(page);
  await page.reload();
  await expect(original).toHaveCount(1);
  await expect(problem).toHaveCount(1);
  await expect(page.getByText('2 charts, 1 damaged', { exact: true })).toBeVisible();
  expect(await storedDraft(page)).toBe(raw);
  expect(await page.evaluate((key) => localStorage.getItem(key), recoveryKey)).toBe(damaged);
});

test('Undo restores a deleted chart after reloading the library', async ({ page }) => {
  await createSampleChart(page);
  await openExamples(page);
  const original = libraryChart(page, SAMPLE_TITLE);
  await expect(original).toBeVisible();
  await chooseLibraryAction(page, SAMPLE_TITLE, 'Delete chart');
  await expect(original).toHaveCount(0);
  await expect(page.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true })).toBeVisible();
  await page.reload();
  await expect(original).toHaveCount(0);
  await expect(page.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(original).toBeVisible();
});

test('a save in another tab updates the title and edited time in an open library', async ({ context }) => {
  const seedPage = await context.newPage();
  await createSampleChart(seedPage);
  await seedPage.close();
  const libraryPage = await context.newPage();
  await openExamples(libraryPage);
  await expect(libraryChart(libraryPage, SAMPLE_TITLE)).toBeVisible();
  await backdateLibraryChart(libraryPage, SAMPLE_TITLE, 2);
  await libraryPage.reload();
  await expect(libraryChart(libraryPage, SAMPLE_TITLE)).toBeVisible();
  expect(await libraryEditedTime(libraryPage, SAMPLE_TITLE)).toBe('Edited 2 hours ago');

  const href = await libraryChart(libraryPage, SAMPLE_TITLE).getAttribute('href');
  if (!href) throw new Error('Expected the chart link to carry a chart hash.');

  const editorPage = await context.newPage();
  await editorPage.goto(`./${href}`);
  await renameOpenChart(editorPage, 'Updated from second tab');

  await expect(libraryChart(libraryPage, 'Updated from second tab')).toBeVisible();
  await expect(libraryChart(libraryPage, SAMPLE_TITLE)).toHaveCount(0);
  await expect.poll(() => libraryEditedTime(libraryPage, 'Updated from second tab')).toBe('Edited just now');
});

test('a real reload after undoing the first suggestion keeps the table', async ({ page }) => {
  await openFirstRun(page);
  await page.getByRole('textbox', { name: 'Your data' }).fill(
    'year,company,revenue\n2021,Apple,10\n2021,Microsoft,20\n2022,Apple,12\n2022,Microsoft,22',
  );
  await page.getByRole('button', { name: 'Create chart' }).click();
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toHaveAccessibleDescription('Change chart type to Line');
  expect((await downloadProject(page)).chartType).toBe('line');
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  // The boundary is a real reload: the opening flag lives in history.state, which survives it.
  await page.reload();
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  const project = await downloadProject(page);
  expect(project.chartType).toBe('table');
  expect(project.spec.type).toBe('table');
  await expect(undo).toBeDisabled();
});
