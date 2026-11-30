/** Axis controls commit operations and retain refused drafts inline. */

import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { expectUndo, readChartDocument, typeNumber } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { sectionHead, select } from '../../../test/visualize-step';

test('axis heads summarize temporal and automatic quantitative scales', async () => {
  const studio = await renderStudio();
  await expect.element(sectionHead(studio, 'Horizontal axis Time axis')).toBeVisible();
  const min = studio.getByRole('textbox', { name: 'Range minimum', exact: true });
  const max = studio.getByRole('textbox', { name: 'Range maximum', exact: true });
  await expect.element(min).toBeVisible();
  await expect
    .poll(async () => (await min.findElement()).getAttribute('placeholder'))
    .toMatch(/^-?\d+(\.\d+)?$/);
  await expect
    .poll(async () => (await max.findElement()).getAttribute('placeholder'))
    .toMatch(/^-?\d+(\.\d+)?$/);
  const low = (await min.findElement()).getAttribute('placeholder');
  const high = (await max.findElement()).getAttribute('placeholder');
  await expect
    .element(sectionHead(studio, `Vertical axis ${low} to ${high}, automatic`))
    .toBeVisible();
});
test('a minimum preserves the rest of the quantitative channel', async () => {
  const studio = await renderStudio();
  const before = await readChartDocument(studio);
  await expect
    .element(studio.getByRole('textbox', { name: 'Range minimum', exact: true }))
    .toBeVisible();
  await typeNumber(studio, 'Range minimum', '0');
  await expectUndo(studio, 'Start the vertical axis at 0');
  const after = await readChartDocument(studio);
  expect(after).toEqual({
    ...before,
    encoding: { ...before.encoding, y: { ...before.encoding.y, scale: { domainMin: 0 } } },
  });
  const maximum = (
    await studio.getByRole('textbox', { name: 'Range maximum', exact: true }).findElement()
  ).getAttribute('placeholder');
  await expect.element(sectionHead(studio, `Vertical axis 0 to ${maximum}`)).toBeVisible();
});
test('a refused range retains its last valid single-ended range until the minimum is cleared', async () => {
  const studio = await renderStudio();
  await expect
    .element(studio.getByRole('textbox', { name: 'Range minimum', exact: true }))
    .toBeVisible();
  await typeNumber(studio, 'Range maximum', '500');
  const before = await readChartDocument(studio);
  expect(before.encoding.y?.scale).toEqual({ domainMax: 500 });
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Range minimum', exact: true }))
    .toBeVisible();
  await typeNumber(studio, 'Range minimum', '700');
  const alert = studio.getByRole('alert').filter({ hasText: 'Range not applied' });
  await expect
    .element(alert)
    .toHaveTextContent(
      'Range not appliedThe minimum has to be below the maximum, 500. The chart keeps its last range until this is fixed.',
    );
  await expect
    .element(studio.getByRole('textbox', { name: 'Range minimum', exact: true }))
    .toHaveAttribute('aria-invalid', 'true');
  await expect
    .element(studio.getByRole('textbox', { name: 'Range maximum', exact: true }))
    .not.toHaveAttribute('aria-invalid', 'true');
  await expect.element(sectionHead(studio, 'Vertical axis Not applied')).toBeVisible();
  expect(await readChartDocument(studio)).toEqual(before);
  await expectUndo(studio, 'End the vertical axis at 500');
  await expect
    .element(studio.getByRole('textbox', { name: 'Range minimum', exact: true }))
    .toBeVisible();
  await typeNumber(studio, 'Range minimum', '');
  await expect.element(alert).not.toBeInTheDocument();
  expect((await readChartDocument(studio)).encoding.y?.scale).toEqual({ domainMax: 500 });
});
test('an invalid draft retains both authored range ends', async () => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = { domainMin: 0, domainMax: 700 };
  });
  const studio = await renderStudio({ project });
  const before = await readChartDocument(studio);
  await expect
    .element(studio.getByRole('textbox', { name: 'Range minimum', exact: true }))
    .toBeVisible();
  await typeNumber(studio, 'Range minimum', '800');
  await expect
    .element(studio.getByRole('alert').filter({ hasText: 'Range not applied' }))
    .toHaveTextContent(
      'Range not appliedThe minimum has to be below the maximum, 700. The chart keeps its last range until this is fixed.',
    );
  expect(await readChartDocument(studio)).toEqual(before);
});
test.each([
  ['linear', '10'],
  ['log', '0'],
] as const)('a refused %s maximum marks only the maximum invalid', async (scale, maximum) => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = { type: scale, domainMin: 20, domainMax: 700 };
  });
  const studio = await renderStudio({ project });
  const before = await readChartDocument(studio);
  const min = studio.getByRole('textbox', { name: 'Range minimum', exact: true });
  const max = studio.getByRole('textbox', { name: 'Range maximum', exact: true });
  await typeNumber(studio, 'Range maximum', maximum);
  await expect
    .element(studio.getByRole('alert').filter({ hasText: 'Range not applied' }))
    .toBeVisible();
  await expect.element(max).toHaveAttribute('aria-invalid', 'true');
  await expect.element(min).not.toHaveAttribute('aria-invalid', 'true');
  expect(await readChartDocument(studio)).toEqual(before);
  await typeNumber(studio, 'Range maximum', '700');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(max).not.toHaveAttribute('aria-invalid', 'true');
  await expect.element(min).not.toHaveAttribute('aria-invalid', 'true');
});
test.each([
  'minimum',
  'maximum',
] as const)('clearing a log range sibling keeps the invalid %s marked', async (end) => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = { type: 'log', domainMin: 20, domainMax: 700 };
  });
  const studio = await renderStudio({ project });
  const before = await readChartDocument(studio);
  const other = end === 'minimum' ? 'maximum' : 'minimum';
  const invalid = studio.getByRole('textbox', { name: `Range ${end}`, exact: true });
  const valid = studio.getByRole('textbox', { name: `Range ${other}`, exact: true });
  await typeNumber(studio, `Range ${end}`, '0');
  await expect.element(invalid).toHaveAttribute('aria-invalid', 'true');
  await typeNumber(studio, `Range ${other}`, '');
  await expect.element(invalid).toHaveAttribute('aria-invalid', 'true');
  await expect.element(valid).not.toHaveAttribute('aria-invalid', 'true');
  await expect.element(invalid).toHaveValue('0');
  await expect.element(valid).toHaveValue('');
  expect(await readChartDocument(studio)).toEqual(before);
  await typeNumber(studio, `Range ${end}`, end === 'minimum' ? '20' : '700');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(invalid).not.toHaveAttribute('aria-invalid', 'true');
  await expect.element(valid).not.toHaveAttribute('aria-invalid', 'true');
});
test('ticks and grid choices apply exact labels and automatic clears the authored grid', async () => {
  const studio = await renderStudio();
  await expect
    .element(studio.getByRole('textbox', { name: 'Number of ticks', exact: true }))
    .toBeVisible();
  await typeNumber(studio, 'Number of ticks', '5');
  await expectUndo(studio, 'Show about 5 ticks on the vertical axis');
  expect((await readChartDocument(studio)).encoding.y?.axis).toMatchObject({ tickCount: 5 });
  const vertical = studio.getByRole('group', { name: /^Vertical axis/ });
  await vertical
    .getByRole('radiogroup', { name: 'Grid', exact: true })
    .getByText('Off', { exact: true })
    .click();
  await expectUndo(studio, 'Hide gridlines on the vertical axis');
  await vertical
    .getByRole('radiogroup', { name: 'Grid', exact: true })
    .getByText('Automatic', { exact: true })
    .click();
  await expectUndo(studio, 'Use automatic gridlines on the vertical axis');
  const axis = (await readChartDocument(studio)).encoding.y?.axis;
  expect(axis && typeof axis === 'object' ? axis.grid : undefined).toBeUndefined();
});
test('temporal axes offer date presets and reject invalid custom formats', async () => {
  const studio = await renderStudio();
  const horizontal = studio.getByRole('group', { name: /^Horizontal axis/ });
  for (const name of ['Range minimum', 'Number of ticks', 'Decimals'])
    await expect
      .element(horizontal.getByRole('textbox', { name, exact: true }))
      .not.toBeInTheDocument();
  await expect
    .element(horizontal.getByRole('radiogroup', { name: 'Grid', exact: true }))
    .toBeVisible();
  await expect.element(horizontal.getByRole('button', { name: /Date labels/ })).toBeVisible();
  await horizontal.getByRole('button', { name: /Date labels/ }).click();
  const options = studio.getByRole('listbox').getByRole('option');
  expect(options.elements().map((option) => option.textContent)).toEqual([
    'Automatic',
    '2024YYYY',
    '’24’YY',
    'Jan 2024MMM YYYY',
    'January 2024MMMM YYYY',
    '2024-01YYYY-MM',
    'Custom format',
  ]);
  const january = studio.getByRole('option', { name: 'Jan 2024', exact: true });
  await expect.element(january).toHaveAccessibleDescription('MMM YYYY');
  await january.click();
  await expectUndo(studio, 'Set the horizontal axis format to “%b %Y”');
  await select(studio, /Date labels/, 'Custom format');
  const format = studio.getByRole('textbox', { name: 'Date format', exact: true });
  await expect.element(format).toHaveValue('%b %Y');
  const before = await readChartDocument(studio);
  await format.fill('%K%%');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.getByText('“%K%%” is not a date format, such as %b %Y.', { exact: true }))
    .toBeVisible();
  expect(await readChartDocument(studio)).toEqual(before);
});
test('scatter swaps complete channels and explains their field names', async () => {
  const studio = await renderStudio({ project: refineProject('point') });
  const before = await readChartDocument(studio);
  const vertical = studio.getByRole('group', { name: /^Vertical axis/ });
  await expect
    .element(
      vertical.getByText(
        'revenue is across and profit is up. Swapping exchanges X and Y in Columns.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await vertical.getByRole('button', { name: 'Swap axes', exact: true }).click();
  await expectUndo(studio, 'Swap the axes');
  expect((await readChartDocument(studio)).encoding).toEqual({
    ...before.encoding,
    x: before.encoding.y,
    y: before.encoding.x,
  });
});
test('cleared scatter titles still name their fields in the swap explanation', async () => {
  const studio = await renderStudio({ project: refineProject('point') });
  for (const [axis, title] of [
    ['X', 'Sales'],
    ['Y', 'Profit'],
  ] as const) {
    const field = studio.getByRole('textbox', { name: `${axis} axis title`, exact: true });
    await field.fill(title);
    await studio.userEvent.tab();
    await field.fill('');
    await studio.userEvent.tab();
  }
  const chart = await readChartDocument(studio);
  expect(chart.encoding.x?.axis).toMatchObject({ title: '' });
  expect(chart.encoding.y?.axis).toMatchObject({ title: '' });
  await expect
    .element(
      studio.getByText(
        'revenue is across and profit is up. Swapping exchanges X and Y in Columns.',
        { exact: true },
      ),
    )
    .toBeVisible();
});
test('a line has no swap and keeps title, visibility and zero baseline operations', async () => {
  const studio = await renderStudio();
  await expect
    .element(studio.getByRole('button', { name: 'Swap axes', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('textbox', { name: 'Y axis title', exact: true }).fill('Sales');
  await studio.userEvent.tab();
  await expectUndo(studio, 'Set the vertical axis title to “Sales”');
  await studio
    .getByRole('group', { name: /^Vertical axis/ })
    .getByText('Show axis', { exact: true })
    .click();
  await expectUndo(studio, 'Hide the vertical axis');
  await studio
    .getByRole('group', { name: /^Vertical axis/ })
    .getByText('Show axis', { exact: true })
    .click();
  await select(studio, /Zero baseline/, 'Include zero');
  await expectUndo(studio, 'Include zero on the vertical axis');
});
