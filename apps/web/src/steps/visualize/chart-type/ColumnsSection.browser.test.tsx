/** Column assignments, refusal sentences and immediate chart redraws. */

import { chartOf } from '@openstudio/core/spec-kind';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import { choose, goToTab, importData, select } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio } from '../../../test/visualize-step';

const repeats = '6 categories repeat. Sum them, average them, or show a table.';
const roleNames = /(^|\s)(Labels|Values|Group by|X|Y|Size|Start|End)$/;
const rows = [
  ...rates.data,
  { Year: '2026-01-01', Rate: 0.5, Revenue: 50, Region: 'South', Company: 'Beta' },
];

async function openColumns(type = 'Line') {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(
    studio,
    JSON.stringify({
      ...rates,
      animation: false,
      data:
        type === 'Range plot'
          ? rows.map((row, index) => ({ ...row, Region: `Region ${index}` }))
          : rows,
      encoding: { x: rates.encoding.x, y: rates.encoding.y },
    }),
  );
  await goToTab(studio, 'Chart type');
  if (type !== 'Line') {
    await studio
      .getByRole('tabpanel')
      .getByRole('grid', { name: /^(?!Suggested for your data$).+/ })
      .getByRole('row', { name: type, exact: true })
      .click();
  }
  return studio;
}

async function expectRoles(studio: Studio, roles: readonly string[]) {
  const pickers = studio.getByRole('tabpanel').getByRole('button', { name: roleNames });
  await expect.element(pickers).toHaveLength(roles.length);
  for (const [index, role] of roles.entries())
    await expect.element(pickers.nth(index)).toHaveAccessibleName(new RegExp(`(^|\\s)${role}$`));
}

for (const [type, roles] of [
  ['Bar', ['Labels', 'Values']],
  ['Grouped bar', ['Labels', 'Values', 'Group by']],
  ['Scatter', ['X', 'Y', 'Size', 'Group by']],
  ['Range plot', ['Labels', 'Start', 'End']],
  ['Histogram', ['Values']],
] as const) {
  test(`${type} shows only its Columns roles: ${roles.join(', ')}`, async () => {
    const studio = await openColumns(type);
    await expectRoles(studio, roles);
    if (type === 'Bar' || type === 'Grouped bar') {
      await expect.element(select(studio, 'Values')).toHaveTextContent('Rate');
      await expect
        .element(select(studio, 'Values'))
        .toHaveAccessibleDescription('Choose several columns to draw one series for each.');
    }
    if (type === 'Scatter') {
      await expect.element(select(studio, 'Size')).toHaveTextContent('None');
      await expect.element(select(studio, 'Group by')).toHaveTextContent('None');
      await select(studio, 'Size').click();
      const options = studio.getByRole('listbox').getByRole('option');
      await expect.element(options).toHaveLength(1);
      await expect.element(options).toHaveAccessibleName('None');
      await options.click();
      await expect.element(studio.getByRole('listbox')).not.toBeInTheDocument();
    }
  });
}

test('Group by Region on a line draws one line per region and records "Group by Region"', async () => {
  const studio = await openColumns();
  const before = await readDocument(studio);
  const drawing = preview(studio).getByRole('img', { name: /^Line chart showing/ });
  const ungrouped = (await drawing.findElement()).innerHTML;
  await expect.element(select(studio, 'Group by')).toHaveTextContent('None');
  await choose(studio, 'Group by', 'Region');
  await expect.element(select(studio, 'Group by')).toHaveTextContent('Region');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Group by Region');
  expect(await readDocument(studio)).toMatchObject({
    mark: 'line',
    encoding: { x: { field: 'Year' }, y: { field: 'Rate' }, color: { field: 'Region' } },
  });
  await expect.poll(async () => (await drawing.findElement()).innerHTML).not.toBe(ungrouped);
  const lines = preview(studio).getByLabelText(/: line with \d+ data points$/);
  await expect.element(lines).toHaveLength(2);
  await expect
    .element(preview(studio).getByLabelText('North: line with 2 data points', { exact: true }))
    .toBeVisible();
  await expect
    .element(preview(studio).getByLabelText('South: line with 2 data points', { exact: true }))
    .toBeVisible();
  await expect.element(preview(studio).getByText('North', { exact: true }).first()).toBeVisible();
  await expect.element(preview(studio).getByText('South', { exact: true }).first()).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readDocument(studio)).toEqual(before);
});

test('"None" clears Group by and records "Clear Group by" when Labels are unique', async () => {
  const studio = await openColumns();
  await choose(studio, 'Group by', 'Region');
  const grouped = await readDocument(studio);
  await choose(studio, 'Group by', 'None');
  await expect.element(select(studio, 'Group by')).toHaveTextContent('None');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Clear Group by');
  const cleared = await readDocument(studio);
  expect(chartOf(cleared)?.encoding.color).toBeUndefined();
  expect(cleared).toMatchObject({
    mark: 'line',
    encoding: { x: { field: 'Year' }, y: { field: 'Rate' } },
  });
  await expect.element(studio.getByRole('tabpanel').getByRole('alert')).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readDocument(studio)).toEqual(grouped);
});

test('Values lists only numeric columns and checks several columns without closing', async () => {
  const studio = await openColumns();
  await select(studio, 'Values').click();
  const listbox = studio.getByRole('listbox');
  const options = listbox.getByRole('option');
  await expect.element(options).toHaveLength(2);
  await expect.element(options.nth(0)).toHaveAccessibleName('Rate');
  await expect.element(options.nth(1)).toHaveAccessibleName('Revenue');
  await expect.element(listbox).toHaveAttribute('aria-multiselectable', 'true');
  await expect.element(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  await expect.element(options.nth(1)).toHaveAttribute('aria-selected', 'false');
  await options.nth(1).click();
  await expect.element(listbox).toBeVisible();
  await expect.element(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  await expect.element(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await studio.userEvent.keyboard('{Escape}');
});

test('a numeric column in Labels is not offered for Values, but other numbers still are', async () => {
  const studio = await openColumns();
  await choose(studio, 'Labels', 'Revenue');
  await expect.element(select(studio, 'Labels')).toHaveTextContent('Revenue');
  await select(studio, 'Values').click();
  const options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(1);
  await expect.element(options).toHaveAccessibleName('Rate');
  await studio.userEvent.keyboard('{Escape}');
  expect(await readDocument(studio)).toMatchObject({
    encoding: { x: { field: 'Revenue' }, y: { field: 'Rate' } },
  });
});

test('setting Labels to a numeric column on Bar is refused with its sentence', async () => {
  const studio = await openColumns('Bar');
  const before = await readDocument(studio);
  await choose(studio, 'Labels', 'Revenue');
  await expect
    .element(studio.getByRole('tabpanel').getByRole('alert'))
    .toHaveTextContent('Labels takes text or date columns. Revenue is number.');
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(select(studio, 'Labels')).toHaveTextContent('Year');
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Bars', exact: true })
        .getByRole('row', { name: 'Bar', exact: true }),
    )
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Bar chart showing/ }))
    .toBeVisible();
});

test('changing Values on a Bar chart redraws it with no Apply button', async () => {
  const studio = await openColumns('Bar');
  const drawing = preview(studio).getByRole('img', { name: /^Bar chart showing/ });
  const before = (await drawing.findElement()).innerHTML;
  await choose(studio, 'Values', 'Revenue');
  await expect.element(select(studio, 'Values')).toHaveTextContent('Revenue');
  expect(await readDocument(studio)).toMatchObject({
    encoding: { x: { field: 'Revenue' }, y: { field: 'Year' } },
  });
  await expect.poll(async () => (await drawing.findElement()).innerHTML).not.toBe(before);
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Bars', exact: true })
        .getByRole('row', { name: 'Bar', exact: true }),
    )
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(studio.getByRole('tabpanel').getByRole('button', { name: /Apply/ }))
    .not.toBeInTheDocument();
});

test('clearing Group by when Labels repeat shows the repeats sentence on the alert line', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type' });
  const before = await readDocument(studio);
  await expect.element(select(studio, 'Group by')).toHaveTextContent('company');
  await choose(studio, 'Group by', 'None');
  await expect
    .element(studio.getByRole('tabpanel').getByRole('alert').getByText(repeats, { exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('alert')).toHaveLength(1);
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(select(studio, 'Group by')).toHaveTextContent('company');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('the small multiples switch is absent for Bar', async () => {
  const studio = await openColumns('Bar');
  await expect.element(select(studio, 'Values')).toHaveTextContent('Rate');
  await expect
    .element(studio.getByRole('tabpanel').getByRole('switch', { name: 'Small multiples' }))
    .not.toBeInTheDocument();
});
