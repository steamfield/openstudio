/** Pasted spreadsheet values read as the numbers and dates they mean, from the new-chart screen. */

import { expect, test } from 'vitest';
import { columnButton, type Studio } from '../test/data-step';
import { renderStudio } from '../test/studio';

/** Pastes `text` into the new-chart screen and creates the chart, which opens on Data. */
async function createFromPaste(studio: Studio, text: string) {
  await studio.getByRole('textbox', { name: 'Or paste data', exact: true }).fill(text);
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect.element(studio.getByRole('region', { name: 'Data editor' })).toBeVisible();
}

/** Checks how every column's header says it is read, and every cell of the grid as written, row by row. */
async function expectGrid(
  studio: Studio,
  types: Record<string, 'Text' | 'Number' | 'Date'>,
  rows: readonly (readonly string[])[],
) {
  const grid = studio.getByRole('region', { name: 'Data editor' });
  const columns = Object.keys(types);
  for (const column of columns)
    await expect
      .element(columnButton(grid, column))
      .toHaveAccessibleName(new RegExp(`^${column} column, ${types[column]}\\b`));
  for (const [row, values] of rows.entries())
    for (const [index, value] of values.entries())
      await expect
        .element(
          grid.getByRole('textbox', { name: `${columns[index]}, row ${row + 1}`, exact: true }),
        )
        .toHaveValue(value);
}

test('a pasted European table reads its months, percents, negatives, euros and years', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await createFromPaste(
    studio,
    [
      'Month;Rate;Change;Budget;Year',
      'Mar 2020;4,4 %;(1,2);€1.234,50;2020',
      'Apr 2020;14,8 %;10,4;€2.345,00;2020',
      'May 2020;13,3 %;(1,5);€3.456,75;2020',
    ].join('\n'),
  );
  await expectGrid(
    studio,
    { Month: 'Date', Rate: 'Number', Change: 'Number', Budget: 'Number', Year: 'Date' },
    [
      ['Mar 2020', '4,4 %', '(1,2)', '€1.234,5', '2020'],
      ['Apr 2020', '14,8 %', '10,4', '€2.345', '2020'],
      ['May 2020', '13,3 %', '(1,5)', '€3.456,75', '2020'],
    ],
  );
});

test('a footnoted value keeps its column text while grouped numbers beside it read', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await createFromPaste(
    studio,
    [
      'State,Rate,Labor force',
      'Alabama,3.1,"2,345,678"',
      'Alaska,8.1*,"367,000"',
      'Arizona,4.0,"3,712,045"',
    ].join('\n'),
  );
  await expectGrid(studio, { State: 'Text', Rate: 'Text', 'Labor force': 'Number' }, [
    ['Alabama', '3.1', '2,345,678'],
    ['Alaska', '8.1*', '367,000'],
    ['Arizona', '4.0', '3,712,045'],
  ]);
});
