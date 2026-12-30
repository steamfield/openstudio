/**
 * The "Stack columns into series" control through the real app: the wide-to-multi-line journey
 * the RFC names as its success criterion, and the phone layout of the dialog.
 */

import { expect, test } from 'vitest';
import { choose, downloadProject, goToTab, importData, type Studio } from '../../test/data-step';
import { stackColumns } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';
import { chooseTable } from './choose-table.test-support';

const COMPANIES = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'];
const WIDE = [
  'year,Apple,Microsoft,Alphabet,Amazon,Meta',
  '2019,260,126,162,280,71',
  '2020,274,143,183,386,86',
  '2021,366,168,258,470,118',
].join('\n');

type Row = Record<string, unknown>;

/** Chooses the Line tile in the Chart type tab. */
async function chooseLines(studio: Studio) {
  const lines = studio
    .getByRole('grid', { name: 'Lines and areas', exact: true })
    .getByRole('row', { name: 'Line', exact: true });
  await lines.click();
  await expect.element(lines).toHaveAttribute('aria-selected', 'true');
}

test('a pasted wide table becomes a line chart of five series after stacking its columns', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, WIDE);
  await chooseTable(studio);

  await stackColumns(studio, COMPANIES, 'company', 'revenue');
  await goToTab(studio, 'Chart type');
  await chooseLines(studio);
  await choose(studio, 'Values', 'revenue');
  await choose(studio, 'Group by', 'company');
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Chart preview', exact: true })
        .getByRole('img', { name: /^Line chart showing/ }),
    )
    .toBeVisible();

  const saved = await downloadProject(studio);
  expect(saved.recipe).toEqual([
    expect.objectContaining({
      kind: 'stack',
      owner: 'data',
      columns: COMPANIES,
      key: 'company',
      value: 'revenue',
    }),
  ]);
  expect(saved.spec.mark).toBe('line');
  expect(saved.spec.encoding).toMatchObject({
    x: { field: 'year' },
    y: { field: 'revenue' },
    color: { field: 'company' },
    key: { field: '_studioStack' },
  });
  const { data } = saved.spec as { data: Row[] };
  expect(data).toHaveLength(15);
  expect(data.map((row) => [row.year, row.company, row.revenue])).toEqual(
    saved.source.flatMap((row: Row) =>
      COMPANIES.map((company) => [row.year, company, row[company]]),
    ),
  );
  for (const company of COMPANIES)
    expect(data.filter((row) => row.company === company).map((row) => row.revenue)).toHaveLength(3);
});

test('stacking leaves a named undo step and one undo restores the wide table', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, WIDE);
  await chooseTable(studio);
  await stackColumns(studio, COMPANIES, 'company', 'revenue');

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Stack 5 columns into company / revenue');
  await undo.click();
  expect((await downloadProject(studio)).recipe).toEqual([]);
});

test('typing a corrected stack heading clears the refusal and Enter stacks the columns', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, WIDE);
  await chooseTable(studio);
  await studio.getByRole('button', { name: 'Stack columns into series' }).click();
  const dialog = studio.getByRole('dialog', { name: 'Stack columns into series' });
  for (const name of COMPANIES) await dialog.getByText(name, { exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Name column' }).fill('company');
  const input = dialog.getByRole('textbox', { name: 'Value column' });
  await input.fill('year');
  await dialog.getByRole('button', { name: 'Stack columns', exact: true }).click();
  const error = dialog.getByText('Give every column a unique, nonempty heading.', { exact: true });
  await expect.element(error).toBeVisible();
  await input.fill('revenue');
  await expect.element(error).not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Stack 5 columns into company / revenue');
  const saved = await downloadProject(studio);
  expect(saved.spec.data.map((row: Row) => [row.company, row.revenue])).toEqual([
    ['Apple', 260],
    ['Microsoft', 126],
    ['Alphabet', 162],
    ['Amazon', 280],
    ['Meta', 71],
    ['Apple', 274],
    ['Microsoft', 143],
    ['Alphabet', 183],
    ['Amazon', 386],
    ['Meta', 86],
    ['Apple', 366],
    ['Microsoft', 168],
    ['Alphabet', 258],
    ['Amazon', 470],
    ['Meta', 118],
  ]);
});
