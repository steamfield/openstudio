/**
 * The "Stack columns into series" control through the real app: the wide-to-multi-line journey
 * the RFC names as its success criterion, and the phone layout of the dialog.
 */

import { expect, test } from 'vitest';
import {
  choose,
  downloadProject,
  goToStep,
  goToTab,
  importData,
  type Studio,
} from '../../test/data-step';
import { stackColumns } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';

const PHONE = { width: 390, height: 844 };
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

/** Chooses Table so preparation can remove the suggestion's encoded columns. */
async function chooseTable(studio: Studio) {
  await goToTab(studio, 'Chart type');
  const table = studio
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Table', exact: true });
  await table.click();
  await expect.element(table).toHaveAttribute('aria-selected', 'true');
  await goToStep(studio, 'Data');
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

test('at phone size the stack dialog and its buttons fit the screen', async () => {
  const studio = await renderStudio({ hash: '#/data', viewport: PHONE });
  await importData(studio, WIDE);
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Stack columns into series', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Stack columns into series' });
  await expect
    .element(dialog.getByRole('group', { name: 'Columns to stack', exact: true }))
    .toBeVisible();

  const parts = [
    dialog,
    dialog.getByRole('textbox', { name: 'Name column', exact: true }),
    dialog.getByRole('textbox', { name: 'Value column', exact: true }),
    dialog.getByRole('button', { name: 'Stack columns', exact: true }),
    dialog.getByRole('button', { name: 'Cancel', exact: true }),
  ];
  for (const part of parts) {
    const { left, right, top, bottom } = (await part.findElement()).getBoundingClientRect();
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(PHONE.width);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(PHONE.height);
  }
  expect(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  ).toBeLessThanOrEqual(1);
});
