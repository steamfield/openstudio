/** The grouped gallery and ranked suggestions through the real editor. */

import { chartOf, tableOf } from '@openstudio/core/spec-kind';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { branchVisits } from '@openstudio/core/test/generate/branch-visits';
import { styledChart } from '@openstudio/core/test/generate/styled-charts';
import { rankingTable } from '@openstudio/core/test/generate/tables-series';
import { describe, expect, test } from 'vitest';
import { addTypedNote } from '../../../test/annotate-step';
import {
  choose,
  downloadProject,
  goToTab,
  importCsvFile,
  importData,
  openImport,
  select,
} from '../../../test/data-step';
import { expectUndo } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio } from '../../../test/visualize-step';
import { choroplethFrom } from '../refine/map/fixtures/color-map-project';
import { setRow, useButton } from './geography-picker.test-support';

const chartType = '#/visualize/chart-type';
const groups = [
  [
    'Bars',
    ['Bar', 'Stacked bar', 'Grouped bar', 'Split bars', 'Lollipop', 'Dot plot', 'Range plot'],
  ],
  ['Columns', ['Column', 'Stacked column', 'Grouped column']],
  ['Lines and areas', ['Line', 'Area', 'Stacked area']],
  ['Parts of a whole', ['Pie', 'Donut', 'Election donut']],
  ['Distribution', ['Histogram']],
  ['Correlation', ['Scatter']],
  ['Tables and maps', ['Table', 'Choropleth map', 'Symbol map']],
] as const;
const repeats = '6 categories repeat. Sum them, average them, or show a table.';

function gallery(studio: Studio, group: string) {
  return studio.getByRole('tabpanel').getByRole('grid', { name: group, exact: true });
}

function tile(studio: Studio, group: string, name: string) {
  return gallery(studio, group).getByRole('row', { name, exact: true });
}

function suggestions(studio: Studio) {
  return gallery(studio, 'Suggested for your data');
}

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

// One row per drawing path: a chart redraws in place, a table replaces the drawing. Each type's
// build is pinned in `packages/core/src/chart-types`.
for (const [group, name, image] of [
  ['Parts of a whole', 'Pie', /^Pie chart showing/],
  ['Tables and maps', 'Table', null],
] as const) {
  test(`picking a tile in ${group} redraws the chart and selects ${name}`, async () => {
    const studio = await renderStudio({ hash: '#/data' });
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
    if (name === 'Pie') {
      const dialog = studio.getByRole('dialog', { name: 'Switch to Pie?' });
      await expect.element(dialog.getByText('Removes the axis title “Rate”.')).toBeVisible();
      await dialog.getByRole('button', { name: 'Use Pie' }).click();
    }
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

async function acceptLineStyleLoss(studio: Studio, name: string) {
  const dialog = studio.getByRole('dialog', { name: `Switch to ${name}?` });
  await expect
    .element(dialog.getByText(/Removes line styles for Amazon, Apple and Alphabet\./))
    .toBeVisible();
  await dialog.getByRole('button', { name: `Use ${name}`, exact: true }).click();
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
  await acceptLineStyleLoss(studio, 'Grouped bar');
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

test('series tiles explain the missing group and Compare supplies both values', async () => {
  const studio = await renderStudio();
  await importData(studio, 'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421');
  await goToTab(studio, 'Chart type');
  const before = await readDocument(studio);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Bar');
  const grouped = tile(studio, 'Bars', 'Grouped bar');
  for (const name of ['Grouped bar', 'Split bars', 'Stacked column', 'Grouped column']) {
    const row = tile(studio, name.endsWith('column') ? 'Columns' : 'Bars', name);
    await expect.element(row).toHaveAttribute('aria-disabled', 'true');
    await expect.element(row).toHaveAccessibleDescription('Needs a group or several values');
  }
  (await grouped.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(grouped.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(grouped).toHaveFocus();
  await expect.element(tile(studio, 'Bars', 'Bar')).toHaveAttribute('aria-selected', 'true');
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Bar');
  await studio
    .getByRole('button', { name: 'Compare 2023 and 2024 in Grouped bar', exact: true })
    .click();
  await expectUndo(studio, 'Change chart type to Grouped bar');
  await expect.element(grouped).toHaveAttribute('aria-selected', 'true');
  expect((await readDocument(studio)).data.map((row) => row.Value)).toEqual([
    98461, 101652, 91750, 93421,
  ]);
});

test('a refused pick explains repeats at the focused tile and leaves the chart', async () => {
  const studio = await renderStudio({ hash: chartType });
  const before = await readDocument(studio);
  await tile(studio, 'Bars', 'Bar').click();
  const alert = studio.getByRole('tabpanel').getByRole('alert');
  await expect.element(alert.getByText(repeats, { exact: true })).toBeVisible();
  await expect.element(tile(studio, 'Bars', 'Bar')).toHaveAccessibleDescription(repeats);
  await expect.element(tile(studio, 'Bars', 'Bar')).toHaveFocus();
  await expect.element(studio.getByRole('alert')).toHaveLength(1);
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(tile(studio, 'Bars', 'Bar')).toHaveAttribute('aria-selected', 'false');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Line chart showing/ }))
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await tile(studio, 'Lines and areas', 'Area').click();
  await acceptLineStyleLoss(studio, 'Area');
  await expect
    .element(tile(studio, 'Lines and areas', 'Area'))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(alert).not.toBeInTheDocument();
});

test('choosing Area changes the chart and Undo restores Line, title and data', async () => {
  const studio = await renderStudio({ hash: chartType });
  const before = await readDocument(studio);
  await tile(studio, 'Lines and areas', 'Area').click();
  await acceptLineStyleLoss(studio, 'Area');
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

// The ranking for each kind of data is `packages/core/src/chart-types/suggest.test.ts`. These rows
// keep the In use mark and the row's place above the groups, and an imported table's profile
// reaching the row under the gallery's names (`point` shows as Scatter).
for (const [profile, contents, names] of [
  ['dates take precedence over text', null, ['Line', 'Area', 'Column']],
  ['two numbers', 'First,Second\n1,10\n2,20', ['Scatter', 'Histogram']],
] as const) {
  test(`the suggestion row shows up to three tiles in ranking order: ${profile}`, async () => {
    const studio = await renderStudio({ hash: contents ? '#/data' : chartType });
    if (contents) await importData(studio, contents);
    await goToTab(studio, 'Chart type');
    const row = suggestions(studio);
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

async function addSwitchNote(studio: Studio, x: string, y: string) {
  await goToTab(studio, 'Annotate');
  await addTypedNote(studio, { kind: 'Text', anchors: [x, y], text: 'Keep this note' });
  await expect.element(preview(studio).getByText('Keep this note', { exact: true })).toBeVisible();
  await goToTab(studio, 'Chart type');
}

test('switch keeps notes and colors: Line to Stacked area', async () => {
  const studio = await renderStudio();
  const color = studio.getByRole('textbox', { name: 'Amazon color', exact: true });
  const input = await color.findElement();
  if (!(input instanceof HTMLInputElement)) throw new Error('Expected a series color input');
  const edited = input.value.slice(0, -1) + (input.value.endsWith('0') ? 'f' : '0');
  await color.fill(edited);
  await studio.userEvent.keyboard('{Enter}');
  await addSwitchNote(studio, '2019-01-01', '100');
  const before = await readDocument(studio);
  await tile(studio, 'Lines and areas', 'Stacked area').click();
  await acceptLineStyleLoss(studio, 'Stacked area');
  await expect
    .element(tile(studio, 'Lines and areas', 'Stacked area'))
    .toHaveAttribute('aria-selected', 'true');
  const after = chartOf(await readDocument(studio));
  expect(after?.encoding.color).toEqual(chartOf(before)?.encoding.color);
  expect(after?.annotations).toEqual(chartOf(before)?.annotations);
  expect(after?.chrome).toEqual(before.chrome);
  await expect.element(preview(studio).getByText('Keep this note', { exact: true })).toBeVisible();
});

test('the gallery asks before losing a dashed series and end labels and Undo restores both', async () => {
  const project = styledChart('line');
  const axis = chartOf(project.spec)?.encoding.y;
  if (!axis) throw new Error('Missing sales axis');
  axis.scale = { domainMin: 0, domainMax: 450 };
  const studio = await renderStudio({ hash: chartType, project });
  const before = await readDocument(studio);
  await expect.element(preview(studio).getByText('Target', { exact: true })).toBeVisible();
  await tile(studio, 'Columns', 'Grouped column').click();
  const dialog = studio.getByRole('dialog', { name: 'Switch to Grouped column?' });
  await expect
    .element(
      dialog.getByText('Removes the line style for Acme. Removes end labels.', { exact: true }),
    )
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Use Grouped column' }).click();
  await expectUndo(studio, 'Change chart type to Grouped column');
  const after = chartOf(await readDocument(studio));
  expect(after?.annotations).toEqual(chartOf(before)?.annotations);
  await expect.element(preview(studio).getByText('Target', { exact: true })).toBeVisible();
  expect(after?.seriesStyles).toBeUndefined();
  expect(after?.endpointLabels).toBeUndefined();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readDocument(studio)).toEqual(before);
});

test('Columns names the note on a lost category and Undo restores the drawing', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Label,Area,Value\nA,North,10\nB,South,20\nC,East,30');
  await goToTab(studio, 'Chart type');
  await tile(studio, 'Lines and areas', 'Line').click();
  await choose(studio, 'Labels', 'Label');
  await addSwitchNote(studio, 'B', '20');
  const before = await readDocument(studio);
  await choose(studio, 'Labels', 'Area');
  await expectUndo(studio, 'Use Area as labels');
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification', exact: true })
        .getByText('Removes the note “Keep this note”.', { exact: true }),
    )
    .toBeVisible();
  expect(chartOf(await readDocument(studio))?.annotations).toEqual([]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(preview(studio).getByText('Keep this note', { exact: true })).toBeVisible();
});

test('a lossy gallery choice asks before removing a note and Undo restores it', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Label,Value\nA,10\nB,20\nC,30');
  await goToTab(studio, 'Chart type');
  await tile(studio, 'Lines and areas', 'Line').click();
  await addSwitchNote(studio, 'B', '20');
  const before = await readDocument(studio);
  await tile(studio, 'Parts of a whole', 'Pie').click();
  const dialog = studio.getByRole('dialog', { name: 'Switch to Pie?' });
  await expect
    .element(dialog.getByText('Removes the note “Keep this note”.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Use Pie' }).click();
  await expect
    .element(tile(studio, 'Parts of a whole', 'Pie'))
    .toHaveAttribute('aria-selected', 'true');
  expect(chartOf(await readDocument(studio))?.annotations ?? []).toEqual([]);
  await expect
    .element(preview(studio).getByText('Keep this note', { exact: true }))
    .not.toBeInTheDocument();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Pie');
  await undo.click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification', exact: true })
        .getByText('Removes the note “Keep this note”.', { exact: true }),
    )
    .not.toBeInTheDocument();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(preview(studio).getByText('Keep this note', { exact: true })).toBeVisible();
});

test('the question select lists its six options; Parts of a whole narrows the row and Anything restores the ranking', async () => {
  const studio = await renderStudio({ hash: chartType });
  const before = await readDocument(studio);
  const question = select(studio, 'What do you want to show?');
  await expect.element(question).toHaveTextContent('Anything');
  await question.click();
  const options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(6);
  for (const [index, name] of [
    'Anything',
    'Comparison',
    'Change over time',
    'Distribution',
    'Parts of a whole',
    'Relationship',
  ].entries())
    await expect.element(options.nth(index)).toHaveAccessibleName(name);
  await studio.getByRole('option', { name: 'Parts of a whole', exact: true }).click();
  await expect.element(suggestions(studio).getByRole('row')).toHaveLength(3);
  for (const [index, name] of ['Donut', 'Pie', 'Stacked column'].entries())
    await expect
      .element(suggestions(studio).getByRole('row').nth(index))
      .toHaveAccessibleName(name);
  await choose(studio, 'What do you want to show?', 'Anything');
  await expect
    .element(suggestions(studio).getByRole('row', { name: 'Line', exact: true }))
    .toBeVisible();
  await expect.element(suggestions(studio).getByRole('row')).toHaveLength(3);
  for (const [index, name] of ['Line', 'Area', 'Column'].entries())
    await expect
      .element(suggestions(studio).getByRole('row').nth(index))
      .toHaveAccessibleName(name);
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await choose(studio, 'What do you want to show?', 'Parts of a whole');
  await suggestions(studio).getByRole('row', { name: 'Stacked column', exact: true }).click();
  await acceptLineStyleLoss(studio, 'Stacked column');
  const after = await readDocument(studio);
  expect(after).toMatchObject({
    mark: 'bar',
    encoding: {
      x: { field: 'year' },
      y: { field: 'revenue', stack: 'zero' },
      color: { field: 'company' },
    },
  });
  expect(after.chrome).toEqual(before.chrome);
});

test('Relationship with only one numeric column offers no suggestion and keeps the gallery available', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Label,Value\nA,10\nB,20');
  await goToTab(studio, 'Chart type');
  const before = await readDocument(studio);
  await expect.element(suggestions(studio).getByRole('row')).toHaveLength(3);
  await choose(studio, 'What do you want to show?', 'Relationship');
  await expect.element(suggestions(studio).getByRole('row')).not.toBeInTheDocument();
  await expect.element(tile(studio, 'Bars', 'Bar')).toHaveAttribute('aria-selected', 'true');
  await expect.element(tile(studio, 'Tables and maps', 'Table')).toBeVisible();
  expect(await readDocument(studio)).toEqual(before);
});

/** Column picker filtering and refusals through the real editor. */
describe('column picker filtering and refusals', () => {
  test('Group by offers incompatible columns and refuses one on the tab alert line', async () => {
    const studio = await renderStudio();
    await importData(studio, 'year,company,revenue,profit\n2020,A,10,1\n2021,A,20,2');
    await goToTab(studio, 'Chart type');
    const before = await readDocument(studio);
    await select(studio, 'Group by').click();
    const options = studio.getByRole('listbox').getByRole('option');
    await expect.element(options).toHaveLength(5);
    for (const [index, name] of ['None', 'year', 'company', 'revenue', 'profit'].entries())
      await expect.element(options.nth(index)).toHaveAccessibleName(name);
    await options.nth(4).click();
    const alert = studio.getByRole('alert');
    await expect.element(alert).toHaveLength(1);
    await expect.element(alert).toHaveTextContent('Group by takes text columns. profit is number.');
    expect(await readDocument(studio)).toEqual(before);
    await expect.element(select(studio, 'Group by')).toHaveTextContent('None');
    await choose(studio, 'Group by', 'company');
    await expect.element(alert).not.toBeInTheDocument();
    await expect.element(select(studio, 'Group by')).toHaveTextContent('company');
  });

  test('range endpoints offer only unused numeric columns and refresh after an edit', async () => {
    const studio = await renderStudio();
    await importData(studio, 'label,low,high,other\nA,1,2,3\nB,4,5,6');
    await goToTab(studio, 'Chart type');
    await studio
      .getByRole('grid', { name: 'Bars', exact: true })
      .getByRole('row', { name: 'Range plot', exact: true })
      .click();
    await select(studio, 'End').click();
    let options = studio.getByRole('listbox').getByRole('option');
    await expect.element(options).toHaveLength(2);
    await expect.element(options.nth(0)).toHaveAccessibleName('high');
    await expect.element(options.nth(1)).toHaveAccessibleName('other');
    await options.nth(1).click();
    await expect.element(select(studio, 'End')).toHaveTextContent('other');
    await select(studio, 'Start').click();
    options = studio.getByRole('listbox').getByRole('option');
    await expect.element(options).toHaveLength(2);
    await expect.element(options.nth(0)).toHaveAccessibleName('low');
    await expect.element(options.nth(1)).toHaveAccessibleName('high');
    await studio.userEvent.keyboard('{Escape}');
    expect(await readDocument(studio)).toMatchObject({
      mark: 'range',
      encoding: { x: { field: 'low' }, x2: { field: 'other' }, y: { field: 'label' } },
    });
  });
});

test('importing 1200 categories keeps a table and suggests Table while Bar remains available', async () => {
  const table = rankingTable({
    measure: 'unemployment',
    entityNames: Array.from({ length: 1200 }, (_, index) => `District ${index + 1}`),
  });
  const studio = await renderStudio({ hash: '#/data' });
  await importCsvFile(await openImport(studio), table.csv, 'districts.csv');
  await goToTab(studio, 'Chart type');
  await expect
    .element(tile(studio, 'Tables and maps', 'Table'))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(preview(studio).getByRole('grid')).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await expect
    .poll(() =>
      suggestions(studio)
        .getByRole('row')
        .elements()
        .map((row) => row.textContent),
    )
    .toEqual(['TableIn use']);
  await expect.element(tile(studio, 'Bars', 'Bar')).not.toHaveAttribute('aria-disabled', 'true');
  const document = tableOf(await readDocument(studio));
  expect(document).not.toBeNull();
  if (!document) throw new Error('Expected the imported table.');
  expect(document.data.map(({ [document.rowKey ?? '']: _id, ...row }) => row)).toEqual(table.rows);
});

test('the suggested Column keeps Central first, highlighted and annotated without a prompt', async () => {
  const studio = await renderStudio({ hash: chartType, project: branchVisits() });
  const before = await readDocument(studio);
  await tile(studio, 'Suggested for your data', 'Column').click();
  await expect.element(tile(studio, 'Columns', 'Column')).toHaveAttribute('aria-selected', 'true');
  await expect
    .element(preview(studio).getByText('2,000 ahead of Valley', { exact: true }))
    .toBeVisible();
  const next = chartOf(await readDocument(studio));
  expect(next?.encoding.color).toEqual(chartOf(before)?.encoding.color);
  expect(next?.encoding.x?.sort).toBe('-y');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Column');
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});

test('canceling a suggested Donut leaves the original Bar and history intact', async () => {
  const studio = await renderStudio({ hash: chartType, project: branchVisits() });
  const before = await readDocument(studio);
  await tile(studio, 'Suggested for your data', 'Donut').click();
  const dialog = studio.getByRole('dialog', { name: 'Switch to Donut?' });
  await expect
    .element(
      dialog.getByText('Removes the note “2,000 ahead of Valley”. Resets the Branch sort.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Keep current' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('a map tile warns before the geography picker and leaves the original chart until a set is applied', async () => {
  const studio = await renderStudio({ hash: chartType, project: branchVisits() });
  const before = await readDocument(studio);
  await tile(studio, 'Tables and maps', 'Choropleth map').click();
  const confirm = studio.getByRole('dialog', { name: 'Switch to Choropleth map?' });
  await expect.element(confirm.getByText(/Removes the note “2,000 ahead of Valley”/)).toBeVisible();
  await confirm.getByRole('button', { name: 'Use Choropleth map' }).click();
  const picker = studio.getByRole('dialog', { name: 'Choose a geography for the map' });
  await expect.element(picker).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(picker).not.toBeInTheDocument();
  expect(await readDocument(studio)).toEqual(before);
});

test('changing the question omits a Grouped bar with no automatic group', async () => {
  const studio = await renderStudio();
  await importData(studio, 'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421');
  await goToTab(studio, 'Chart type');
  const grouped = tile(studio, 'Bars', 'Grouped bar');
  await expect.element(grouped).toHaveAttribute('aria-disabled', 'true');
  await choose(studio, 'What do you want to show?', 'Comparison');
  await expect
    .element(tile(studio, 'Suggested for your data', 'Grouped bar'))
    .not.toBeInTheDocument();
  await expect.element(grouped.getByRole('alert')).not.toBeInTheDocument();
  await choose(studio, 'What do you want to show?', 'Distribution');
  await choose(studio, 'What do you want to show?', 'Comparison');
  await expect.element(grouped.getByRole('alert')).not.toBeInTheDocument();
  await tile(studio, 'Suggested for your data', 'Column').click();
  await expectUndo(studio, 'Change chart type to Column');
});

test('Sum removes the note warning on Undo and restores it on Redo', async () => {
  const studio = await renderStudio();
  await addSwitchNote(studio, '2019-01-01', '100');
  const before = await downloadProject(studio);
  await tile(studio, 'Bars', 'Bar').click();
  await studio.getByRole('alert').getByRole('button', { name: 'Sum', exact: true }).click();
  await expectUndo(studio, 'Sum repeated categories');
  const warning = studio
    .getByRole('region', { name: 'Notification', exact: true })
    .getByText(
      'Removes the note “Keep this note”. Removes line styles for Amazon, Apple and Alphabet. Removes end labels.',
      { exact: true },
    );
  await expect.element(warning).toBeVisible();
  const after = await downloadProject(studio);
  expect(after.spec.annotations ?? []).toEqual([]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(preview(studio).getByText('Keep this note', { exact: true })).toBeVisible();
  await expect.element(warning).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(after);
  await expect.element(warning).toBeVisible();
});

test('Line through Table retains the titles of both axes', async () => {
  const studio = await renderStudio();
  const x = studio.getByRole('textbox', { name: 'X axis title', exact: true });
  const y = studio.getByRole('textbox', { name: 'Y axis title', exact: true });
  await x.fill('Financial year');
  await y.fill('Revenue in billions');
  await studio.userEvent.keyboard('{Tab}');
  await expectUndo(studio, 'Set the vertical axis title to “Revenue in billions”');
  await goToTab(studio, 'Chart type');
  await tile(studio, 'Tables and maps', 'Table').click();
  await expectUndo(studio, 'Change chart type to Table');
  await tile(studio, 'Lines and areas', 'Line').click();
  await expectUndo(studio, 'Change chart type to Line');
  await goToTab(studio, 'Refine');
  await expect.element(x).toHaveValue('Financial year');
  await expect.element(y).toHaveValue('Revenue in billions');
});

test('Choropleth through Table retains its palette, steps and hand matches', async () => {
  const project = await choroplethFrom(
    'State,Count,Rate\nTexas,40,4.1\nOhio,15,4.6\nUtah,16,2.9\nIowa,20,3.3\nCalfornia,14,3.8',
    { name: 'map.setMeasure', input: { field: 'Rate' } },
    { name: 'map.assignRegion', input: { place: 'Calfornia', featureId: '06' } },
    { name: 'map.setPalette', input: { scheme: 'green' } },
    { name: 'map.setColorScale', input: { mode: 'stepped', method: 'equal', classes: 4 } },
  );
  const studio = await renderStudio({ hash: chartType, project });
  const before = await downloadProject(studio);
  await tile(studio, 'Tables and maps', 'Table').click();
  await expectUndo(studio, 'Change chart type to Table');
  await tile(studio, 'Tables and maps', 'Choropleth map').click();
  await useButton(studio, 'US states').click();
  await expectUndo(studio, 'Change chart type to Choropleth map');
  const after = await downloadProject(studio);
  expect([after.spec.encoding.color, after.geography]).toEqual([
    before.spec.encoding.color,
    before.geography,
  ]);
  await goToTab(studio, 'Refine');
  await expect.element(studio.getByRole('textbox', { name: 'Number of steps' })).toHaveValue('4');
});

test('a switch that cannot keep an axis title waits for confirmation', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Label,Value\nA,10\nB,20\nC,30');
  await goToTab(studio, 'Chart type');
  await tile(studio, 'Lines and areas', 'Line').click();
  await goToTab(studio, 'Refine');
  await studio
    .getByRole('textbox', { name: 'Y axis title', exact: true })
    .fill('Revenue in billions');
  await studio.userEvent.keyboard('{Tab}');
  await expectUndo(studio, 'Set the vertical axis title to “Revenue in billions”');
  await goToTab(studio, 'Chart type');
  const before = await downloadProject(studio);
  await tile(studio, 'Parts of a whole', 'Pie').click();
  const dialog = studio.getByRole('dialog', { name: 'Switch to Pie?' });
  await expect.element(dialog).toBeVisible();
  await expect
    .element(dialog.getByText('Removes the axis title “Revenue in billions”.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Keep current' }).click();
  expect(await downloadProject(studio)).toEqual(before);
});

test('switching a customized map to a line warns before discarding its settings', async () => {
  const project = await choroplethFrom('State,Rate\nTexas,4.1\nOhio,4.6\nUtah,2.9', {
    name: 'map.setPalette',
    input: { scheme: 'green' },
  });
  const studio = await renderStudio({ hash: chartType, project });
  const before = await downloadProject(studio);
  await tile(studio, 'Lines and areas', 'Line').click();
  const dialog = studio.getByRole('dialog', { name: 'Switch to Line?' });
  await expect.element(dialog).toBeVisible();
  await expect
    .element(dialog.getByText('Removes the map colors and place matches.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Keep current' }).click();
  expect(await downloadProject(studio)).toEqual(before);
});

test('a table counts hand matches for its original boundaries only', async () => {
  const project = await choroplethFrom('State,Rate\nTexas,4.1\nOhio,4.6\nUtah,2.9\nCalfornia,3.8', {
    name: 'map.assignRegion',
    input: { place: 'Calfornia', featureId: '06' },
  });
  const studio = await renderStudio({ hash: chartType, project });
  await tile(studio, 'Tables and maps', 'Table').click();
  await expectUndo(studio, 'Change chart type to Table');
  await tile(studio, 'Tables and maps', 'Choropleth map').click();
  await expect
    .element(setRow(studio, 'US states'))
    .toHaveAccessibleName(/^US states\s*4 of 4 match\s/);
  await setRow(studio, 'World countries').click();
  await expect
    .element(studio.getByText('Changing boundaries removes the saved place matches.'))
    .toBeVisible();
});

test('a single observation per region suggests and draws regional bars even with opening dates', async () => {
  const studio = await renderStudio();
  await importData(studio, 'Region,Sales,Opened\nNorth,80,2024-01-01\nSouth,100,2024-02-01');
  await goToTab(studio, 'Chart type');
  await expect
    .poll(() =>
      suggestions(studio)
        .getByRole('row')
        .elements()
        .map((row) => row.textContent),
    )
    .toEqual(['BarIn use', 'Column', 'Donut']);
  await tile(studio, 'Bars', 'Bar').click();
  await expect
    .poll(() =>
      preview(studio)
        .getByLabelText(/^(North|South):/)
        .elements()
        .map((bar) => bar.getAttribute('aria-label'))
        .sort(),
    )
    .toEqual(['North: 80', 'South: 100']);
});

test('distinct dates in each region still draw a separate line per region', async () => {
  const studio = await renderStudio();
  await importData(
    studio,
    'Region,Sales,Day\nNorth,80,2024-01-01\nSouth,100,2024-02-01\nNorth,90,2024-03-01\nSouth,85,2024-04-01',
  );
  await goToTab(studio, 'Chart type');
  await expect
    .poll(() =>
      preview(studio)
        .getByLabelText(/line with \d+ data points$/i)
        .elements()
        .map((line) => line.getAttribute('aria-label'))
        .sort(),
    )
    .toEqual(['North: line with 2 data points', 'South: line with 2 data points']);
});

test('Stacked bar explains the missing group before the press and offers both columns', async () => {
  const studio = await renderStudio();
  await importData(studio, 'State,2023,2024\nMaryland,60,40\nUtah,75,25');
  await goToTab(studio, 'Chart type');
  const stack = tile(studio, 'Bars', 'Stacked bar');
  await expect.element(stack).toHaveAttribute('aria-disabled', 'true');
  await expect.element(stack).toHaveAccessibleDescription('Needs a group or several values');
  await studio
    .getByRole('button', { name: 'Stack 2023 and 2024 in Stacked bar', exact: true })
    .click();
  await expectUndo(studio, 'Change chart type to Stacked bar');
  await expect.element(stack).toHaveAttribute('aria-disabled', 'false');
  await expect.element(stack).toHaveAttribute('aria-selected', 'true');
  await expect
    .poll(() =>
      preview(studio)
        .getByLabelText(/^(Maryland|Utah),/)
        .elements()
        .map((bar) => bar.getAttribute('aria-label'))
        .sort(),
    )
    .toEqual(['Maryland, 2023: 60', 'Maryland, 2024: 40', 'Utah, 2023: 75', 'Utah, 2024: 25']);
});
