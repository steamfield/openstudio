/** Notices above the grid for mixed columns and ambiguous dates, computed from the current values. */

import { expect, test } from 'vitest';
import { downloadProject, goToStep, importData, preview, type Studio } from '../../test/data-step';
import { cell, editCell, expectCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';
import { sourceValues } from './data.test-support';

const STATES = [
  'Alabama',
  'Alaska',
  'Arizona',
  'Arkansas',
  'California',
  'Colorado',
  'Connecticut',
  'Delaware',
  'Florida',
  'Georgia',
];
const RATES = ['3.1', '6.4', '4.0', '3.3', '5.2', '8.1*', '4.4', '4.2', '2.9', '3.4'];
/** Ten states whose sixth rate is footnoted, with a count column that reads as numbers throughout. */
const MIXED = [
  'State,Rate,Count',
  ...STATES.map((state, i) => `${state},${RATES[i]},${(i + 1) * 100}`),
].join('\n');
const MIXED_SENTENCE =
  'Rate is read as text. 9 of 10 values look like numbers. Row 6 holds “8.1*”. A chart cannot use this column for values until it is a number.';
const DATES = 'Day,value\n03/04/2020,1\n05/06/2021,2\n07/08/2022,3';
const DAY_FIRST = 'Day first: 3 April 2020, 5 June 2021, 7 August 2022';
const MONTH_FIRST = 'Month first: March 4, 2020, May 6, 2021, July 8, 2022';

function notices(studio: Studio) {
  return studio.getByRole('region', { name: 'Column notices', exact: true });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

test('a mixed column gets one notice naming its first unread row, and only that column does', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, MIXED);
  const region = notices(studio);
  await expect.element(region.getByText(MIXED_SENTENCE, { exact: true })).toBeVisible();
  await expect.poll(() => region.getByRole('status').elements().length).toBe(1);
  await expect
    .element(region.getByRole('button', { name: 'Go to row 6', exact: true }))
    .toBeVisible();
  await expect
    .element(region.getByRole('button', { name: 'Read as number, leave row 6 empty', exact: true }))
    .toBeVisible();
});

test('“Go to row” pages to the row and focuses its cell', async () => {
  const rates = Array.from({ length: 30 }, (_, i) => (i === 25 ? '8.1*' : `${i + 1}.5`));
  const studio = await renderStudio({ hash: '#/data' });
  await importData(
    studio,
    ['Place,Rate', ...rates.map((rate, i) => `P${i + 1},${rate}`)].join('\n'),
  );
  const region = notices(studio);
  await expect
    .element(
      region.getByText(
        'Rate is read as text. 29 of 30 values look like numbers. Row 26 holds “8.1*”. A chart cannot use this column for values until it is a number.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(cell(studio, 'Rate', 26)).not.toBeInTheDocument();
  await region.getByRole('button', { name: 'Go to row 26', exact: true }).click();
  await expect.element(cell(studio, 'Rate', 26)).toHaveFocus();
  await expectCell(studio, 'Rate', 26, '8.1*');
});

test('reading as number with the row left empty empties only that row, and undo brings the notice back', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, MIXED);
  await notices(studio)
    .getByRole('button', { name: 'Read as number, leave row 6 empty', exact: true })
    .click();
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Read Rate as number and leave 1 value empty');
  await expect.element(notices(studio)).not.toBeInTheDocument();
  expect(await sourceValues(studio, 'Rate')).toEqual([
    3.1,
    6.4,
    4,
    3.3,
    5.2,
    null,
    4.4,
    4.2,
    2.9,
    3.4,
  ]);
  await undoButton(studio).click();
  await expect.element(notices(studio).getByText(MIXED_SENTENCE, { exact: true })).toBeVisible();
});

test('notices follow the current values: a fixed value removes it, a new bad value brings it back', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, MIXED);
  await expect.element(notices(studio).getByText(MIXED_SENTENCE, { exact: true })).toBeVisible();
  await editCell(studio, 'Rate', 6, '8.1');
  await expect.element(notices(studio)).not.toBeInTheDocument();

  await editCell(studio, 'Rate', 3, 'x');
  await expect
    .element(
      notices(studio).getByText(
        'Rate is read as text. 9 of 10 values look like numbers. Row 3 holds “x”. A chart cannot use this column for values until it is a number.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await notices(studio).getByRole('button', { name: 'Go to row 3', exact: true }).click();
  await expect.element(cell(studio, 'Rate', 3)).toHaveFocus();
});

test('an ambiguous date column offers both readings, and choosing one reads the column', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, DATES);
  const region = notices(studio);
  await expect
    .element(region.getByText('Dates in Day could be read two ways', { exact: true }))
    .toBeVisible();
  await expect
    .element(region.getByRole('button', { name: MONTH_FIRST, exact: true }))
    .toBeVisible();
  await region.getByRole('button', { name: DAY_FIRST, exact: true }).click();
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Read Day as date, as DD/MM/YYYY');
  await expect.element(notices(studio)).not.toBeInTheDocument();
  expect(await sourceValues(studio, 'Day')).toEqual(['2020-04-03', '2021-06-05', '2022-08-07']);

  await undoButton(studio).click();
  await expect.element(region.getByRole('button', { name: DAY_FIRST, exact: true })).toBeVisible();
  expect(await sourceValues(studio, 'Day')).toEqual(['03/04/2020', '05/06/2021', '07/08/2022']);
});

test('a mixed date fix lists every lost value and keeps undated totals off the axis', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const dates = [
    '2024-01-15',
    '02/03/2024',
    '15 Mar 2024',
    '2024-04-01',
    '2024-05-01',
    '2024-06-01',
  ];
  await importData(
    studio,
    ['Day,Visitors', ...dates.map((date, i) => `${date},${[120, 250, 300, 180, 95, 260][i]}`)].join(
      '\n',
    ),
  );
  const fix = notices(studio).getByRole('button', { name: /^Read as date/ });
  await expect.element(fix).toHaveAccessibleName('Read as date, leave rows 2 and 3 empty');
  await fix.click();
  const notice = studio.getByRole('region', { name: 'Notification' });
  await expect
    .element(notice.getByText('2 rows have blank dates in Day.', { exact: true }))
    .toBeVisible();
  const explanation = notice.element().textContent;
  await notice.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Sum repeated categories');
  await expectCell(studio, 'Day', 2, '');
  await expectCell(studio, 'Day', 3, '');
  expect(await sourceValues(studio, 'Day')).toEqual([dates[0], null, null, ...dates.slice(3)]);
  const { spec } = await downloadProject(studio);
  expect(
    spec.data.map((row: { Day: string; Visitors: number }) => [row.Day, row.Visitors]),
  ).toEqual([
    [dates[0], 120],
    [dates[3], 180],
    [dates[4], 95],
    [dates[5], 260],
  ]);
  await goToStep(studio, 'Visualize');
  const drawing = preview(studio).getByRole('img', { name: /^Bar chart showing/ });
  await expect.element(drawing.getByText('260', { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      drawing
        .getByText(/^\d+$/)
        .elements()
        .map((t) => Number(t.textContent))
        .sort((a, b) => a - b),
    )
    .toEqual([0, 50, 95, 100, 120, 150, 180, 200, 250, 260]);
  expect(explanation).toContain(
    'Sum and Average leave those 2 rows off the chart. Show a table to keep every row.',
  );
  await goToStep(studio, 'Data');
  await undoButton(studio).click();
  await expectCell(studio, 'Day', 2, dates[1]);
  await expectCell(studio, 'Day', 3, dates[2]);
  expect(await sourceValues(studio, 'Day')).toEqual(dates);
});

test('the number fix counts every value it will empty including placeholders beyond the sample', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const values = [...Array(25).fill('3.5'), ...Array(21).fill('oops'), 'n/a'];
  await importData(
    studio,
    ['Place,Rate,Count', ...values.map((value, i) => `P${i},${value},1`)].join('\n'),
  );
  const fix = notices(studio).getByRole('button', { name: /^Read as number/ });
  await expect.element(fix).toHaveAccessibleName('Read as number, leave 22 rows empty');
  await fix.click();
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Read Rate as number and leave 22 values empty');
  expect(await sourceValues(studio, 'Rate')).toEqual([
    ...Array(25).fill(3.5),
    ...Array(22).fill(null),
  ]);
  await undoButton(studio).click();
  expect(await sourceValues(studio, 'Rate')).toEqual(values);
});
