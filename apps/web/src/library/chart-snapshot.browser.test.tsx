/** The real chart import surfaces must stop at review before saving a snapshot. */
import { expect, test } from 'vitest';
import { openStore } from '../store/open-store';
import { paste } from '../test/clipboard';
import { downloadProject, openImport } from '../test/data-step';
import { dropImport } from '../test/drag';
import { expectCell } from '../test/grid';
import { renderStudio } from '../test/studio';

const chart = {
  spec: {
    mark: 'line',
    encoding: {
      x: { field: 'year', type: 'ordinal' },
      y: { field: 'income', type: 'quantitative' },
    },
    chrome: {
      title: 'Income in Utah',
      source: { text: 'Census, current dollars', href: 'https://example.org/acs' },
    },
  },
  data: [
    { year: 2019, income: 75780 },
    { year: 2021, income: 79449 },
  ],
  sql: 'SELECT year, income FROM census/median-household-income WHERE state_name = ? LIMIT 2',
  sql_params: ['Utah'],
};
const text = JSON.stringify(chart);
const review = { name: 'Review OpenData chart', exact: true };

test('a pasted chart shows its rows, credit and uncertain completeness before saving just the snapshot', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const { store } = await openStore();
  const before = await store.list();
  await paste(document.body, text);
  const dialog = studio.getByRole('dialog', review);
  await expect.element(dialog.getByText('Income in Utah', { exact: true })).toBeVisible();
  await expect
    .element(dialog.getByText('Dataset: census/median-household-income', { exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByText('2 rows · Completeness unknown', { exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByText('Reader credit: Census, current dollars', { exact: true }))
    .toBeVisible();
  await expect.element(dialog.getByText('https://example.org/acs', { exact: true })).toBeVisible();
  await expect
    .element(
      dialog.getByText(
        'This creates a separate, editable chart. Studio saves the data and design without saving or running the query.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(dialog.getByText("Query filters: state_name = 'Utah'", { exact: true }))
    .toBeVisible();
  await expect.element(dialog.getByText('Query limit: 2 rows', { exact: true })).toBeVisible();
  const sample = dialog.getByRole('grid', { name: 'Sample rows' });
  await expect.element(sample.getByRole('columnheader', { name: 'year' })).toBeVisible();
  expect(
    sample
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['yearincome', '201975780', '202179449']);
  expect(await store.list()).toEqual(before);
  await dialog.getByRole('button', { name: 'Create snapshot' }).click();
  await expectCell(studio, 'year', 1, '2019');
  const project = await downloadProject(studio);
  expect(project.source).toEqual(chart.data);
  expect(project.spec.chrome).toEqual(chart.spec.chrome);
  expect(project.spec.encoding.x).toEqual(chart.spec.encoding.x);
  expect(project).not.toHaveProperty('dataOrigin');
  expect(JSON.stringify(project)).not.toContain('SELECT year');
});

test('cancelling a dropped chart leaves the library untouched and the form ready', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const { store } = await openStore();
  const before = await store.list();
  const data = Array.from({ length: 9 }, (_, i) => ({ year: 2010 + i, income: 50000 + i }));
  await dropImport(
    studio,
    new File([JSON.stringify({ ...chart, data, truncated: false })], 'income.json', {
      type: 'application/json',
    }),
  );
  const dialog = studio.getByRole('dialog', review);
  await expect
    .element(dialog.getByText('First 8 of 9 rows · Reported as complete', { exact: true }))
    .toBeVisible();
  const sample = dialog.getByRole('grid', { name: 'Sample rows' });
  await expect.element(sample.getByRole('columnheader', { name: 'income' })).toBeVisible();
  expect(
    sample
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['yearincome', ...data.slice(0, 8).map(({ year, income }) => String(year) + income)]);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(studio.getByRole('button', { name: 'Choose a file' })).toBeEnabled();
  expect(await store.list()).toEqual(before);
});

test('an incomplete chart leaves the original paste available to correct', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const { store } = await openStore();
  const before = await store.list();
  const field = studio.getByRole('textbox', { name: 'Your data' });
  const cut = JSON.stringify({ ...chart, truncated: true });
  await field.fill(cut);
  await studio.getByRole('button', { name: 'Create chart' }).click();
  await expect.element(studio.getByRole('alert').getByText(/truncated|incomplete/i)).toBeVisible();
  await expect.element(field).toHaveValue(cut);
  expect(await store.list()).toEqual(before);
});

test('cancelling snapshot review in Data preserves the paste and the current project', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const before = await downloadProject(studio);
  const dialog = await openImport(studio);
  const field = dialog.getByRole('textbox', { name: 'Or paste data' });
  await field.fill(text);
  await dialog.getByRole('button', { name: 'Preview your data' }).click();
  const confirmation = studio.getByRole('dialog', review);
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(field).toHaveValue(text);
  await dialog.getByRole('button', { name: 'Close Start with your data' }).click();
  expect(await downloadProject(studio)).toEqual(before);
});

test('pasting a chart on Data offers a separate chart even in replace mode', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const original = location.hash;
  const before = await downloadProject(studio);
  await paste(document.body, text);
  const dialog = studio.getByRole('dialog', { name: 'Start with your data' });
  await expect
    .element(dialog.getByText('This JSON opens as a separate chart.', { exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: /Import action/ }))
    .not.toBeInTheDocument();
  await dialog.getByRole('button', { name: 'Preview your data' }).click();
  await studio.getByRole('dialog', review).getByRole('button', { name: 'Create snapshot' }).click();
  await expectCell(studio, 'income', 2, '79449');
  expect((await downloadProject(studio)).source).toEqual(chart.data);
  location.hash = original;
  await expectCell(studio, 'revenue', 1, '280');
  expect(await downloadProject(studio)).toEqual(before);
});

test('a numeric sample aligns values even when the first observation is missing', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const data = [{ year: 2019, income: null }, chart.data[1]];
  await paste(document.body, JSON.stringify({ ...chart, data }));
  const sample = studio.getByRole('dialog', review).getByRole('grid', { name: 'Sample rows' });
  const amount = sample.getByRole('gridcell', { name: '79449', exact: true });
  await expect.element(amount).toBeVisible();
  expect(getComputedStyle(amount.element()).justifyContent).toBe('flow-end');
});
