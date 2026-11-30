/** The grouped gallery and ranked suggestions through the real editor. */
import { expect, test } from 'vitest';
import { choose, goToStep, goToTab, importData, select } from '../../../test/data-step';
import { rates } from '../../../test/fixtures/phase-3-projects';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio } from '../../../test/visualize-step';

const chartType = '#/visualize/chart-type';
const groups = [
  [
    'Bars',
    ['Bar', 'Stacked bar', 'Grouped bar', 'Split bars', 'Lollipop', 'Dot plot', 'Range plot'],
  ],
  ['Columns', ['Column', 'Stacked column', 'Grouped column']],
  ['Lines and areas', ['Line', 'Area', 'Stacked area']],
  ['Parts of a whole', ['Pie', 'Donut']],
  ['Distribution', ['Histogram']],
  ['Correlation', ['Scatter']],
  ['Tables and maps', ['Table']],
] as const;
const repeats =
  'Several observations share a category and series. Use Data to filter or summarize, or choose Table to show every row.';

function gallery(studio: Studio, group: string) {
  return studio.getByRole('tabpanel').getByRole('grid', { name: group, exact: true });
}

function tile(studio: Studio, group: string, name: string) {
  return gallery(studio, group).getByRole('row', { name, exact: true });
}

function suggestions(studio: Studio) {
  return gallery(studio, 'Suggested for your data');
}

test('Labels stays set after dismissing the phone sheet and visiting Data', async () => {
  const studio = await renderStudio({
    viewport: { width: 390, height: 844 },
  });
  await importData(studio, JSON.stringify(rates));
  await goToStep(studio, 'Visualize');
  await studio.getByRole('button', { name: /^Editor panel,/ }).click();
  await goToTab(studio, 'Chart type');
  await choose(studio, 'Labels', 'Revenue');
  await expect.element(select(studio, 'Labels')).toHaveTextContent('Revenue');
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('button', { name: /^Editor panel,/ }))
    .toHaveAttribute('aria-expanded', 'false');
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
  await studio.getByRole('button', { name: /^Editor panel,/ }).click();
  await goToTab(studio, 'Chart type');
  await expect.element(select(studio, 'Labels')).toHaveTextContent('Revenue');
  expect(await readDocument(studio)).toMatchObject({ encoding: { x: { field: 'Revenue' } } });
});

test('chart types are grouped in gallery order, with only the current gallery tile selected', async () => {
  const studio = await renderStudio({ hash: chartType });
  const grids = studio.getByRole('tabpanel').getByRole('grid', {
    name: /^(?!Suggested for your data$).+/,
  });
  await expect.element(grids).toHaveLength(groups.length);
  for (const [index, [group, names]] of groups.entries()) {
    await expect
      .element(
        studio
          .getByRole('tabpanel')
          .getByRole('heading', { level: 2, name: group, exact: true })
          .first(),
      )
      .toBeVisible();
    await expect.element(grids.nth(index)).toHaveAccessibleName(group);
    const rows = gallery(studio, group).getByRole('row');
    await expect.element(rows).toHaveLength(names.length);
    for (const [position, name] of names.entries()) {
      await expect.element(rows.nth(position)).toHaveAccessibleName(name);
    }
  }
  const selected = grids.getByRole('row', { selected: true });
  await expect.element(selected).toHaveLength(1);
  await expect.element(selected).toHaveAccessibleName('Line');
});

for (const [group, name, image] of [
  ['Bars', 'Bar', /^Bar chart showing/],
  ['Columns', 'Column', /^Bar chart showing/],
  ['Lines and areas', 'Area', /^Area chart showing/],
  ['Parts of a whole', 'Pie', /^Pie chart showing/],
  ['Distribution', 'Histogram', /^Histogram showing/],
  ['Correlation', 'Scatter', /^Scatter plot showing/],
  ['Tables and maps', 'Table', null],
] as const) {
  test(`picking a tile in ${group} redraws the chart and selects ${name}`, async () => {
    const studio = await renderStudio();
    await importData(
      studio,
      JSON.stringify({
        ...rates,
        animation: false,
        data: rates.data.map((row, index) => ({ ...row, Region: `Region ${index}` })),
      }),
    );
    await goToTab(studio, 'Chart type');
    const drawing = preview(studio).getByRole('img', { name: / showing / });
    const before = (await drawing.findElement()).innerHTML;
    const documentBefore = await readDocument(studio);
    await tile(studio, group, name).click();
    await expect.element(tile(studio, group, name)).toHaveAttribute('aria-selected', 'true');
    await expect
      .element(tile(studio, 'Lines and areas', 'Line'))
      .toHaveAttribute('aria-selected', 'false');
    if (image) {
      await expect.element(preview(studio).getByRole('img', { name: image })).toBeVisible();
      await expect.poll(async () => (await drawing.findElement()).innerHTML).not.toBe(before);
    } else {
      await expect.element(preview(studio).getByRole('grid')).toBeVisible();
      await expect.element(drawing).not.toBeInTheDocument();
    }
    const after = await readDocument(studio);
    expect(after.data).toEqual(documentBefore.data);
    expect(after.chrome).toEqual(documentBefore.chrome);
  });
}

test('arrow keys move across tiles without applying until Enter, and Tab moves between groups', async () => {
  const studio = await renderStudio({ hash: chartType });
  const before = await readDocument(studio);
  (await tile(studio, 'Bars', 'Bar').findElement()).focus();
  await studio.userEvent.keyboard('{ArrowRight}{ArrowRight}');
  await expect.element(tile(studio, 'Bars', 'Grouped bar')).toHaveFocus();
  expect(await readDocument(studio)).toEqual(before);
  (await tile(studio, 'Bars', 'Grouped bar').findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(tile(studio, 'Bars', 'Grouped bar'))
    .toHaveAttribute('aria-selected', 'true');
  await studio.userEvent.tab();
  await expect.element(tile(studio, 'Columns', 'Column')).toHaveFocus();
});

test('a dimmed tile takes focus, announces its reason, and does not apply', async () => {
  const studio = await renderStudio({ hash: chartType });
  const before = await readDocument(studio);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();
  (await tile(studio, 'Distribution', 'Histogram').findElement()).focus();
  await studio.userEvent.tab();
  const scatter = tile(studio, 'Correlation', 'Scatter');
  await expect.element(scatter).toHaveFocus();
  await expect.element(scatter).toHaveAttribute('aria-disabled', 'true');
  await expect.element(scatter).toHaveAccessibleDescription('Needs two numeric columns');
  await expect
    .element(scatter.getByText('Needs two numeric columns', { exact: true }))
    .toBeVisible();
  await studio.userEvent.keyboard('{Enter} ');
  await scatter.click({ force: true });
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(undo).toBeDisabled();
  await expect
    .element(tile(studio, 'Lines and areas', 'Line'))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(studio.getByRole('tabpanel').getByRole('alert')).not.toBeInTheDocument();
});

test('the caption reads "Notes that no longer fit the chart are removed. Undo brings them back."', async () => {
  const studio = await renderStudio({ hash: chartType });
  await expect
    .element(
      studio
        .getByRole('tabpanel')
        .getByText('Notes that no longer fit the chart are removed. Undo brings them back.', {
          exact: true,
        }),
    )
    .toBeVisible();
});

test('a refused pick shows its sentence on the tab alert line and leaves the chart', async () => {
  const studio = await renderStudio({ hash: chartType });
  const before = await readDocument(studio);
  await tile(studio, 'Bars', 'Bar').click();
  const alert = studio.getByRole('tabpanel').getByRole('alert');
  await expect.element(alert).toHaveTextContent(repeats);
  await expect.element(studio.getByRole('alert')).toHaveLength(1);
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(tile(studio, 'Bars', 'Bar')).toHaveAttribute('aria-selected', 'false');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Line chart showing/ }))
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await tile(studio, 'Lines and areas', 'Area').click();
  await expect
    .element(tile(studio, 'Lines and areas', 'Area'))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(alert).not.toBeInTheDocument();
});

test('choosing Area changes the chart and Undo restores Line, title and data', async () => {
  const studio = await renderStudio({ hash: chartType });
  const before = await readDocument(studio);
  await tile(studio, 'Lines and areas', 'Area').click();
  await expect
    .element(tile(studio, 'Lines and areas', 'Area'))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Area chart showing/ }))
    .toBeVisible();
  const after = await readDocument(studio);
  expect(after.chrome?.title).toEqual(before.chrome?.title);
  expect(after.data).toEqual(before.data);
  await expect
    .element(preview(studio).getByText('Amazon pulls away from its peers', { exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readDocument(studio)).toEqual(before);
  await expect
    .element(tile(studio, 'Lines and areas', 'Line'))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Line chart showing/ }))
    .toBeVisible();
});

for (const [profile, contents, names] of [
  ['dates take precedence over text', null, ['Line', 'Area', 'Column']],
  ['text and numbers', 'Label,Value\nA,10\nB,20', ['Bar', 'Column', 'Donut']],
  ['two numbers', 'First,Second\n1,10\n2,20', ['Scatter', 'Histogram']],
  ['one number', 'Value\n10\n20', ['Histogram']],
  ['text only', 'Label\nAlpha\nBeta', []],
] as const) {
  test(`the suggestion row shows up to three tiles in ranking order: ${profile}`, async () => {
    const studio = await renderStudio({ hash: chartType });
    if (contents) await importData(studio, contents);
    await goToTab(studio, 'Chart type');
    const row = suggestions(studio);
    if (!names.length) {
      await expect.element(row.getByRole('row')).not.toBeInTheDocument();
      await expect.element(tile(studio, 'Tables and maps', 'Table')).toBeVisible();
      return;
    }
    await expect.element(row.getByRole('row')).toHaveLength(names.length);
    for (const [index, name] of names.entries())
      await expect.element(row.getByRole('row').nth(index)).toHaveAccessibleName(name);
    const rowBox = (await row.findElement()).getBoundingClientRect();
    const firstGroup = (await gallery(studio, 'Bars').findElement()).getBoundingClientRect();
    expect(rowBox.bottom).toBeLessThanOrEqual(firstGroup.top);
    if (contents === null) {
      await expect.element(row.getByText('In use', { exact: true })).toHaveLength(1);
      await expect
        .element(
          row.getByRole('row', { name: 'Line', exact: true }).getByText('In use', { exact: true }),
        )
        .toBeVisible();
    }
  });
}
