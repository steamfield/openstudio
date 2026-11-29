/** Notices above the grid for mixed columns and ambiguous dates, computed from the current values. */

import { expect, test } from 'vitest';
import { downloadProject, importData, type Studio } from '../../test/data-step';
import { renderStudio } from '../../test/studio';

const PHONE = { width: 390, height: 844 };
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

function cell(studio: Studio, name: string) {
  return studio
    .getByRole('region', { name: 'Data editor' })
    .getByRole('textbox', { name, exact: true });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

async function editCell(studio: Studio, name: string, text: string) {
  await cell(studio, name).fill(text);
  await studio.userEvent.keyboard('{Enter}');
}

async function sourceValues(studio: Studio, column: string): Promise<unknown[]> {
  const project = await downloadProject(studio);
  return project.source.map((row: Record<string, unknown>) => row[column]);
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
  await expect.element(cell(studio, 'Rate, row 26')).not.toBeInTheDocument();
  await region.getByRole('button', { name: 'Go to row 26', exact: true }).click();
  await expect.element(cell(studio, 'Rate, row 26')).toHaveFocus();
  await expect.element(cell(studio, 'Rate, row 26')).toHaveValue('8.1*');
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
  await editCell(studio, 'Rate, row 6', '8.1');
  await expect.element(notices(studio)).not.toBeInTheDocument();

  await editCell(studio, 'Rate, row 3', 'x');
  await expect
    .element(
      notices(studio).getByText(
        'Rate is read as text. 9 of 10 values look like numbers. Row 3 holds “x”. A chart cannot use this column for values until it is a number.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await notices(studio).getByRole('button', { name: 'Go to row 3', exact: true }).click();
  await expect.element(cell(studio, 'Rate, row 3')).toHaveFocus();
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

test('on a phone both notices work and the date readings fit without horizontal scroll', async () => {
  const studio = await renderStudio({ hash: '#/data', viewport: PHONE });
  const rows = STATES.map(
    (state, i) => `${state},${RATES[i]},0${(i % 9) + 1}/0${(i % 3) + 1}/2020`,
  );
  await importData(studio, ['State,Rate,Day', ...rows].join('\n'));
  const region = notices(studio);
  const dayFirst = region.getByRole('button', { name: /^Day first: / });
  const monthFirst = region.getByRole('button', { name: /^Month first: / });
  await expect.element(region.getByText(MIXED_SENTENCE, { exact: true })).toBeVisible();
  await expect.element(dayFirst).toBeVisible();
  await expect.element(monthFirst).toBeVisible();
  for (const option of [dayFirst, monthFirst]) {
    const { left, right } = (await option.findElement()).getBoundingClientRect();
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(PHONE.width);
  }
  expect(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  ).toBeLessThanOrEqual(1);

  await region.getByRole('button', { name: 'Go to row 6', exact: true }).click();
  await expect.element(cell(studio, 'Rate, row 6')).toHaveFocus();
  await dayFirst.click();
  await expect.element(dayFirst).not.toBeInTheDocument();
  await expect.element(region.getByText(MIXED_SENTENCE, { exact: true })).toBeVisible();
});
