/** Column headers say how each column is read, and their menu changes the reading. */

import { run } from '@openstudio/core/test/fixtures/operation-assertions';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import {
  columnButton,
  downloadProject,
  importData,
  importTable,
  readAs,
  type Studio,
} from '../../test/data-step';
import { editCell, expectCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';
import { header, sourceValues } from './data.test-support';

function grid(studio: Studio) {
  return studio.getByRole('region', { name: 'Data editor' });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

/** Chooses `item` in the named group of `column`'s menu and waits for the menu to close. */
async function chooseInMenu(studio: Studio, column: string, group: string, item: string) {
  await columnButton(grid(studio), column).click();
  const menu = studio.getByRole('menu');
  await menu
    .getByRole('group', { name: group, exact: true })
    .getByRole('menuitem', { name: item, exact: true })
    .click();
  await expect.element(menu).not.toBeInTheDocument();
}

test('each header shows its type icon and name, and its reading only when that says more than the type', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(
    studio,
    'Region,Rate,Year\nNorth,"1,234.5",2020\nSouth,,2021\nEast,"2,000.25",2022\nWest,"3,100",2023',
  );
  const columns = [
    ['Region', 'Text', 'text-t', false],
    ['Rate', 'Number, as 1,234.5', 'hash', true],
    ['Year', 'Date, as YYYY', 'calendar-blank', true],
  ] as const;
  for (const [column, label, icon, labelShown] of columns) {
    await expect
      .element(columnButton(grid(studio), column))
      .toHaveAccessibleName(`${column} column, ${label}. Open column menu`);
    const cell = header(studio, column);
    if (labelShown) await expect.element(cell.getByText(label, { exact: true })).toBeVisible();
    else await expect.element(cell.getByText(label, { exact: true })).not.toBeInTheDocument();
    expect((await cell.findElement()).querySelector(`svg[data-icon="${icon}"]`)).not.toBeNull();
  }
  // The rows show the values, so the header repeats none of them.
  await expect
    .element(header(studio, 'Region').getByText('North', { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(header(studio, 'Rate').getByText('1,234.5', { exact: true }))
    .not.toBeInTheDocument();
});

test('hovering a header shows its reading, a summary and its first three values', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(
    studio,
    'Region,Rate,Year\nNorth,"1,234.5",2020\nSouth,,2021\nEast,"2,000.25",2022\nWest,"3,100",2023',
  );
  const cards = [
    [
      'Rate',
      [
        'Number, as 1,234.5',
        'From 1,234.5 to 3,100',
        '3 values, 1 missing',
        'First values',
        '1,234.5',
        '2,000.25',
        '3,100',
      ],
    ],
    [
      'Region',
      ['Text', '4 values, 4 distinct, none missing', 'First values', 'North', 'South', 'East'],
    ],
  ] as const;
  for (const [column, lines] of cards) {
    await columnButton(grid(studio), column).hover();
    const card = studio.getByRole('tooltip');
    await expect.element(card).toBeVisible();
    await expect
      .poll(async () => {
        const element = await card.findElement();
        return element instanceof HTMLElement ? element.innerText.split('\n').filter(Boolean) : [];
      })
      .toEqual(lines);
    await studio.userEvent.unhover(columnButton(grid(studio), column));
    await expect.element(card).not.toBeInTheDocument();
  }
  await columnButton(grid(studio), 'Rate').hover();
  const sample = getComputedStyle(
    await studio.getByRole('tooltip').getByText('2,000.25', { exact: true }).findElement(),
  );
  expect(sample.fontFamily).toMatch(/IBM Plex Mono/);
});

test('reading a text column as Number uses the format its values read in, in one undo step', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region,Rate\nNorth,"1,234.5"\nSouth,"2,000.75"\nEast,"3,100*"');
  await expect
    .element(columnButton(grid(studio), 'Rate'))
    .toHaveAccessibleName('Rate column, Text, 2 of 3 look like numbers. Open column menu');
  await editCell(studio, 'Rate', 3, '3,100');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Edit Rate, row 3');
  await expect
    .element(columnButton(grid(studio), 'Rate'))
    .toHaveAccessibleName('Rate column, Text. Open column menu');

  await readAs(studio, 'Rate', 'Number');
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Read Rate as number, as 1,234.5');
  await expect
    .element(columnButton(grid(studio), 'Rate'))
    .toHaveAccessibleName('Rate column, Number, as 1,234.5. Open column menu');
  expect(await sourceValues(studio, 'Rate')).toEqual([1234.5, 2000.75, 3100]);
  await undoButton(studio).click();
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Edit Rate, row 3');
  expect(await sourceValues(studio, 'Rate')).toEqual(['1,234.5', '2,000.75', '3,100']);
});

test('reading a column as Date refuses with the cell sentence and changes nothing', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, 'Region,value\nNorth,10\nSouth,20');
  await readAs(studio, 'Region', 'Date');
  const notice = studio
    .getByRole('region', { name: 'Region column error', exact: true })
    .getByRole('status');
  await expect
    .element(notice.getByText("Some Region values aren't dates", { exact: true }))
    .toBeVisible();
  await expect
    .element(notice.getByText('“North” and others would become empty.', { exact: true }))
    .toBeVisible();
  await expect
    .element(columnButton(grid(studio), 'Region'))
    .toHaveAccessibleName('Region column, Text. Open column menu');
  await expect.element(undoButton(studio)).toBeDisabled();
  expect(await sourceValues(studio, 'Region')).toEqual(['North', 'South']);
});

test('reading a decimal-comma number column as Text keeps its values as written', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, 'Region;Rate\nNorth;1.234,5\nSouth;2.000');
  await readAs(studio, 'Rate', 'Text');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Read Rate as text');
  await expectCell(studio, 'Rate', 1, '1.234,5');
  await expectCell(studio, 'Rate', 2, '2.000');
  expect(await sourceValues(studio, 'Rate')).toEqual(['1.234,5', '2.000']);
});

test('a new number format re-reads the written values, and undo restores values and format together', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region,Rate\nNorth,1.234\nSouth,5.678');
  await expect
    .element(columnButton(grid(studio), 'Rate'))
    .toHaveAccessibleName('Rate column, Number. Open column menu');
  await chooseInMenu(studio, 'Rate', 'Format', '1.234,5');
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Read Rate as number, as 1.234,5');
  await expect
    .element(columnButton(grid(studio), 'Rate'))
    .toHaveAccessibleName('Rate column, Number, as 1.234,5. Open column menu');
  expect(await sourceValues(studio, 'Rate')).toEqual([1234, 5678]);

  await undoButton(studio).click();
  await expect
    .element(columnButton(grid(studio), 'Rate'))
    .toHaveAccessibleName('Rate column, Number. Open column menu');
  const project = await downloadProject(studio);
  expect(project.source.map((row: Record<string, unknown>) => row.Rate)).toEqual([1.234, 5.678]);
  expect(project.columns.Rate.format).toEqual({
    type: 'number',
    number: { decimal: '.', group: '', prefix: '', suffix: '', parensNegative: false },
  });
});

test('a new date pattern re-reads the written dates', async () => {
  const start = pastedProject(
    dataTable([
      { Day: '03/04/2020', value: '1' },
      { Day: '05/06/2021', value: '2' },
    ]),
  );
  const dayFirst = run(start, 'data.setColumnType', {
    column: 'Day',
    type: 'date',
    format: { type: 'date', date: 'DD/MM/YYYY' },
  });
  if (!dayFirst.ok) throw new Error(dayFirst.message);
  const studio = await renderStudio({ hash: '#/data', project: dayFirst.project });
  await expect
    .element(columnButton(grid(studio), 'Day'))
    .toHaveAccessibleName('Day column, Date, as DD/MM/YYYY. Open column menu');
  await chooseInMenu(studio, 'Day', 'Format', 'MM/DD/YYYY');
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Read Day as date, as MM/DD/YYYY');
  await expect
    .element(columnButton(grid(studio), 'Day'))
    .toHaveAccessibleName('Day column, Date, as MM/DD/YYYY. Open column menu');
  expect(await sourceValues(studio, 'Day')).toEqual(['2020-03-04', '2021-05-06']);
});

test('a long heading stays inside its own column beside another heading', async () => {
  const name = 'Wholesale partners in Europe and North America';
  const project = pastedProject(
    dataTable([{ Month: '2024-01', [name]: 120, Resellers: 60, Stores: 55, Online: 100 }]),
  );
  const studio = await renderStudio({ hash: '#/data', project });
  const label = columnButton(grid(studio), name);
  await expect.element(label).toBeVisible();
  await document.fonts.ready;
  const bounds = header(studio, name).element().getBoundingClientRect();
  const actual = label.element().getBoundingClientRect();
  expect(actual.left >= bounds.left && actual.right <= bounds.right).toBe(true);
});
