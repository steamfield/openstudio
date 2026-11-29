/** Column headers say how each column is read, and their menu changes the reading. */

import { expect, test } from 'vitest';
import { importDelimited } from '../../core/document';
import { tableProject } from '../../core/new-chart';
import {
  columnButton,
  downloadProject,
  importData,
  readAs,
  type Studio,
} from '../../test/data-step';
import { run } from '../../test/fixtures/operation-assertions';
import { renderStudio } from '../../test/studio';

const PHONE = { width: 390, height: 844 };

function grid(studio: Studio) {
  return studio.getByRole('region', { name: 'Data editor' });
}

/**
 * The header cell that holds `column`'s menu button, found by its name, which starts with the
 * button's. (A `filter({ has })` locator matched no header cell in Vitest's browser mode.)
 */
function header(studio: Studio, column: string) {
  return grid(studio).getByRole('columnheader', { name: new RegExp(`^${column} column, `) });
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

/** The values of `column` in the downloaded project's source rows, in row order. */
async function sourceValues(studio: Studio, column: string): Promise<unknown[]> {
  const project = await downloadProject(studio);
  return project.source.map((row: Record<string, unknown>) => row[column]);
}

test('each header names its reading and shows its type icon, label and first three values', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(
    studio,
    'Region,Rate,Year\nNorth,"1,234.5",2020\nSouth,,2021\nEast,"2,000.25",2022\nWest,"3,100",2023',
  );
  const columns = [
    ['Region', 'Text', 'text-t', ['North', 'South', 'East'], 'West'],
    ['Rate', 'Number, as 1,234.5', 'hash', ['1,234.5', '2,000.25', '3,100'], null],
    ['Year', 'Date, as YYYY', 'calendar-blank', ['2020', '2021', '2022'], '2023'],
  ] as const;
  for (const [column, label, icon, samples, fourth] of columns) {
    await expect
      .element(columnButton(grid(studio), column))
      .toHaveAccessibleName(`${column} column, ${label}. Open column menu`);
    const cell = header(studio, column);
    await expect.element(cell.getByText(label, { exact: true })).toBeVisible();
    for (const sample of samples)
      await expect.element(cell.getByText(sample, { exact: true })).toBeVisible();
    if (fourth)
      await expect.element(cell.getByText(fourth, { exact: true })).not.toBeInTheDocument();
    expect((await cell.findElement()).querySelector(`svg[data-icon="${icon}"]`)).not.toBeNull();
  }
  const sample = getComputedStyle(
    await header(studio, 'Rate').getByText('1,234.5', { exact: true }).findElement(),
  );
  expect(sample.textAlign).toBe('right');
  expect(sample.fontFamily).toMatch(/IBM Plex Mono/);
});

test('reading a text column as Number uses the format its values read in, in one undo step', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region,Rate\nNorth,"1,234.5"\nSouth,"2,000.75"\nEast,"3,100*"');
  await expect
    .element(columnButton(grid(studio), 'Rate'))
    .toHaveAccessibleName('Rate column, Text, 2 of 3 look like numbers. Open column menu');
  const east = grid(studio).getByRole('textbox', { name: 'Rate, row 3', exact: true });
  await east.fill('3,100');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Edit the data');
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
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Edit the data');
  expect(await sourceValues(studio, 'Rate')).toEqual(['1,234.5', '2,000.75', '3,100']);
});

test('reading a column as Date refuses with the cell sentence and changes nothing', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region,value\nNorth,10\nSouth,20');
  await readAs(studio, 'Region', 'Date');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(
      notice.getByText(
        '“North” is not a date in Region. Correct the value or read Region as text.',
        {
          exact: true,
        },
      ),
    )
    .toBeVisible();
  await expect
    .element(columnButton(grid(studio), 'Region'))
    .toHaveAccessibleName('Region column, Text. Open column menu');
  await expect.element(undoButton(studio)).toBeDisabled();
  expect(await sourceValues(studio, 'Region')).toEqual(['North', 'South']);
});

test('reading a decimal-comma number column as Text keeps its values as written', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region;Rate\nNorth;1.234,5\nSouth;2.000');
  await readAs(studio, 'Rate', 'Text');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Read Rate as text');
  const cells = ['Rate, row 1', 'Rate, row 2'].map((name) =>
    grid(studio).getByRole('textbox', { name, exact: true }),
  );
  await expect.element(cells[0]).toHaveValue('1.234,5');
  await expect.element(cells[1]).toHaveValue('2.000');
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
  const start = tableProject(importDelimited('Day,value\n03/04/2020,1\n05/06/2021,2'));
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

test('on a phone the column menu reads a column as another type', async () => {
  const studio = await renderStudio({ hash: '#/data', viewport: PHONE });
  await importData(studio, 'Region,Rate\nNorth,10\nSouth,20');
  await readAs(studio, 'Rate', 'Text');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Read Rate as text');
  await expect
    .element(columnButton(grid(studio), 'Rate'))
    .toHaveAccessibleName('Rate column, Text. Open column menu');
  expect(await sourceValues(studio, 'Rate')).toEqual(['10', '20']);
});
