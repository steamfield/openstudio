/** Reviewing a replacement in Data before accepting or cancelling it. */

import { applied } from '@openstudio/core/operations/social-layout.test-support';
import { chartProject, pastedProject } from '@openstudio/core/test/generate/charts';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { openStore } from '../../store/open-store';
import { paste } from '../../test/clipboard';
import { choose, downloadProject, goToStep, preview, select } from '../../test/data-step';
import { expectCell } from '../../test/grid';
import { openedChartId } from '../../test/opened-chart-id';
import { settleOverlays } from '../../test/overlay-motion';
import { headerRowSwitch, removeStep, setHeaderRow } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';

const nextYear = 'State,2025\nMaryland,109500\nUtah,96000';

async function review(text: string) {
  const project = chartProject('bar', {
    title: 'Household income in 2024',
    refine: 0,
    table: dataTable(
      [
        { State: 'Maryland', '2023': 98461, '2024': 101652 },
        { State: 'Utah', '2023': 91750, '2024': 93421 },
      ],
      { roles: { labels: ['State'], values: ['2024'] } },
    ),
  });
  const studio = await renderStudio({ hash: '#/data', project });
  const before = await downloadProject(studio);
  const { store } = await openStore();
  const record = await store.get(openedChartId());
  if (!record) throw new Error('Expected a saved chart before replacement.');
  await paste(document.body, text);
  const dialog = studio.getByRole('dialog', { name: 'Start with your data' });
  const submit = dialog.getByRole('button', { name: 'Replace data', exact: true });
  const columns = dialog.getByRole('group', { name: 'Match replacement columns' });
  const decision = columns.getByRole('radiogroup', { name: 'Heading for 2024' });
  return { studio, dialog, submit, columns, decision, before, store, record };
}

test('mapping a new year shows both rows and needs a heading choice before a single undoable rename', async () => {
  const { studio, dialog, submit, columns, decision, before, store, record } =
    await review(nextYear);
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('Map the replacement fields: 2024.');
  await choose(studio, '2024', '2025', columns);
  await expect
    .element(dialog.getByText('Values from 2025 will appear under 2024.', { exact: true }))
    .toBeVisible();
  const sample = dialog.getByRole('table', { name: 'Sample from 2025' });
  expect(
    sample
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['State', '2025']);
  expect(
    sample
      .getByRole('cell')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Maryland', '109,500', 'Utah', '96,000']);
  await expect.element(submit).toBeDisabled();
  await decision.getByText('Keep 2024', { exact: true }).click();
  await expect.element(submit).toBeEnabled();
  await studio.userEvent.keyboard('{ArrowDown}');
  await expect.element(decision.getByRole('radio', { name: 'Rename to 2025' })).toBeChecked();
  const preview = dialog.getByRole('list', { name: 'Replacement preview' });
  await expect.element(preview.getByText('Rename 2024 to 2025.', { exact: true })).toBeVisible();
  expect(
    preview
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual([
    'Rename 2024 to 2025.',
    'Review 2024 in the chart text. It will stay unchanged.',
    'Removed columns: 2023.',
    'The chart can show these rows.',
    'Publish CSV: 2025, State.',
    'Embed: 2025, State.',
    'Get the data: off.',
  ]);
  expect(await store.get(openedChartId())).toEqual(record);
  await submit.click();
  await expect.element(dialog).not.toBeInTheDocument();
  const saved = await downloadProject(studio);
  expect(saved.source.map(({ _rowId: _id, ...row }: Record<string, unknown>) => row)).toEqual([
    { State: 'Maryland', '2025': 109500 },
    { State: 'Utah', '2025': 96000 },
  ]);
  expect(saved.spec.encoding.x.field).toBe('2025');
  expect(saved.spec.chrome.title).toEqual(before.spec.chrome.title);
  await expect
    .poll(async () => {
      const written = await store.get(record.meta.id);
      return written && { revision: written.meta.revision, project: JSON.parse(written.body) };
    })
    .toEqual({ revision: record.meta.revision + 1, project: saved });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Replace data');
  await undo.click();
  expect(await downloadProject(studio)).toEqual(before);
});

// Fixing a typo in one value says nothing about which column is which, so the author doesn't match
// them again.
test('correcting a pasted value keeps the matched year and its heading choice', async () => {
  const { studio, dialog, submit, columns, decision } = await review(nextYear);
  await choose(studio, '2024', '2025', columns);
  await decision.getByText('Rename to 2025', { exact: true }).click();
  await expect.element(submit).toBeEnabled();
  await dialog
    .getByRole('textbox', { name: 'Or paste data' })
    .fill(nextYear.replace('109500', '110200'));
  await expect
    .element(
      dialog
        .getByRole('table', { name: 'Sample from 2025' })
        .getByRole('cell', { name: '110,200' }),
    )
    .toBeVisible();
  await expect.element(select(columns, '2024')).toHaveTextContent('2025');
  await expect.element(decision.getByRole('radio', { name: 'Rename to 2025' })).toBeChecked();
  await submit.click();
  await expect.element(dialog).not.toBeInTheDocument();
  const saved = await downloadProject(studio);
  expect(saved.source.map(({ _rowId: _id, ...row }: Record<string, unknown>) => row)).toEqual([
    { State: 'Maryland', '2025': 110200 },
    { State: 'Utah', '2025': 96000 },
  ]);
});

test('changing the heading of a matched column asks for that match again and keeps the other', async () => {
  const { studio, dialog, submit, columns } = await review(
    'Region,2025\nMaryland,109500\nUtah,96000',
  );
  const text = dialog.getByRole('textbox', { name: 'Or paste data' });
  await choose(studio, 'State', 'Region', columns);
  await choose(studio, '2024', '2025', columns);
  await text.fill('Region,2026\nMaryland,109500\nUtah,96000');
  await expect.element(select(columns, '2024')).toHaveTextContent('Choose replacement column');
  await expect.element(select(columns, 'State')).toHaveTextContent('Region');
  await expect.element(submit).toBeDisabled();
});

test('emptying the pasted text starts the column matches over', async () => {
  const { studio, dialog, columns } = await review(nextYear);
  const text = dialog.getByRole('textbox', { name: 'Or paste data' });
  await choose(studio, '2024', '2025', columns);
  await expect.element(select(columns, '2024')).toHaveTextContent('2025');
  await text.fill('');
  await expect.element(columns).not.toBeInTheDocument();
  await text.fill(nextYear);
  await expect.element(select(columns, '2024')).toHaveTextContent('Choose replacement column');
});

test('cancelling an extra column keeps the original file, revision and history', async () => {
  const { studio, dialog, before, store, record } = await review(
    'State,2024,2025\nMaryland,101652,109500\nUtah,93421,96000',
  );
  await dialog.getByText('Keep 2025 in Data', { exact: true }).click();
  await expect.element(dialog.getByRole('checkbox', { name: 'Keep 2025 in Data' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  expect(await downloadProject(studio)).toEqual(before);
  expect(await store.get(openedChartId())).toEqual(record);
  await studio.getByRole('button', { name: 'Import data', exact: true }).click();
  await expect.element(dialog.getByRole('textbox', { name: 'Or paste data' })).toHaveValue('');
});

test('keeping a new column in Data changes the preview and saves the rows without adding it to the chart or reader CSV', async () => {
  const { studio, dialog, submit } = await review(
    'State,2024,2025\nMaryland,101652,109500\nUtah,93421,96000',
  );
  const preview = dialog.getByRole('list', { name: 'Replacement preview' });
  await expect
    .element(preview.getByText('Ignored incoming columns: 2025.', { exact: true }))
    .toBeVisible();
  await expect.element(preview.getByText('Removed columns: 2023.', { exact: true })).toBeVisible();
  await dialog.getByText('Keep 2025 in Data', { exact: true }).click();
  await expect
    .element(preview.getByText('Kept in Data only: 2025.', { exact: true }))
    .toBeVisible();
  await expect
    .element(preview.getByText('Ignored incoming columns: 2025.', { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(preview.getByText('Publish CSV: 2024, State.', { exact: true }))
    .toBeVisible();
  await submit.click();
  await expect.element(dialog).not.toBeInTheDocument();
  const saved = await downloadProject(studio);
  expect(saved.source.map(({ _rowId: _id, ...row }: Record<string, unknown>) => row)).toEqual([
    { State: 'Maryland', '2024': 101652, '2025': 109500 },
    { State: 'Utah', '2024': 93421, '2025': 96000 },
  ]);
  expect(saved.spec.encoding.x.field).toBe('2024');
});

test('the playback preview names the affected steps without paths or IDs', async () => {
  const project = { ...monthlyRates(), sequence: springSequence() };
  const studio = await renderStudio({ hash: '#/data', project });
  const remaining = project.source
    .filter((row) => row.Region !== 'North')
    .map(({ Date: month, Region, Rate }) => ({ Date: month, Region, Rate }));
  await paste(document.body, dataTable(remaining).csv);
  const preview = studio.getByRole('list', { name: 'Replacement preview' });
  await expect.element(preview).toBeVisible();
  expect(
    preview
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual([
    'The data changed. Review the wording of point notes in Steps.',
    'The chart can show these rows.',
    'Playback will stop. Review “Only North” and “Zoom to spring” in Steps.',
    'Publish CSV: Date, Region, Rate.',
    'Embed unavailable. Review Publish before exporting.',
    'Get the data: off.',
  ]);
});

test('Replacement names the filter that excludes every row and succeeds once it is removed', async () => {
  const project = applied(
    pastedProject(
      dataTable([
        { Year: 2024, Sales: 4 },
        { Year: 2023, Sales: 7 },
      ]),
    ),
    [
      {
        name: 'recipe.setFilter',
        input: { match: 'all', conditions: [{ column: 'Year', op: 'equals', value: '2024' }] },
      },
    ],
  );
  const studio = await renderStudio({ hash: '#/data', project });
  const before = await downloadProject(studio);
  const rows = 'Year,Sales\n2025,5\n2025,6';
  await paste(document.body, rows);
  const dialog = studio.getByRole('dialog', { name: 'Start with your data' });
  const submit = dialog.getByRole('button', { name: 'Replace data', exact: true });
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'No rows match “Filtered: Year = 2024”. Remove this step in Data and try again.',
    );
  await expect.element(dialog).not.toHaveTextContent('Spec error');
  await expect.element(submit).toBeDisabled();
  await expect.element(dialog.getByRole('textbox', { name: 'Or paste data' })).toHaveValue(rows);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
  await removeStep(studio, 'Filtered: Year = 2024');
  await paste(document.body, rows);
  await submit.click();
  await expectCell(studio, 'Sales', 1, '5');
  await expectCell(studio, 'Sales', 2, '6');
});

test('Replacement reads fresh headings and Undo restores the previous reading', async () => {
  const project = pastedProject(dataTable([{ North: 'South', '5.5': 2 }]));
  const studio = await renderStudio({ hash: '#/data', project });
  await setHeaderRow(studio, false);
  const before = await downloadProject(studio);
  await paste(document.body, 'Column 1,Column 2\nEast,4\nWest,6');
  const dialog = studio.getByRole('dialog', { name: 'Start with your data' });
  await dialog.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expectCell(studio, 'Column 1', 1, 'East');
  await expect.element(headerRowSwitch(studio)).toBeChecked();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('The new data uses the first row as headings and the original row order.', {
          exact: true,
        }),
    )
    .toBeVisible();
  expect(await downloadProject(studio)).not.toHaveProperty('sourceReading');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Replace data');
  await setHeaderRow(studio, false);
  await expectCell(studio, 'Column 1', 1, 'Column 1');
  await expectCell(studio, 'Column 1', 2, 'East');
  await undo.click();
  await undo.click();
  await expect.element(headerRowSwitch(studio)).not.toBeChecked();
  expect(await downloadProject(studio)).toEqual(before);
});

test('Replacement preview distinguishes visible notes from those left off the chart', async () => {
  const project = chartProject('bar', {
    refine: 0,
    table: dataTable(
      [
        { State: 'Ohio', Sales: 4 },
        { State: 'Iowa', Sales: 6 },
      ],
      { roles: { labels: ['State'], values: ['Sales'] } },
    ),
    edits: ['Ohio', 'Iowa'].map((y) => ({
      name: 'annotation.add',
      input: { draft: { kind: 'text', x: '4', y, text: `${y} total` } },
    })),
  });
  const studio = await renderStudio({ project });
  const chart = preview(studio);
  await expect.element(chart.getByText('Ohio total', { exact: true })).toBeVisible();
  await goToStep(studio, 'Data');
  const before = await downloadProject(studio);
  await paste(document.body, 'State,Sales\nKansas,4\nIowa,7');
  const list = studio.getByRole('list', { name: 'Replacement preview' });
  await expect.element(list).toBeVisible();
  expect(
    list
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual([
    'The chart can show these rows.',
    'The note “Ohio total” will be off the chart.',
    'Keeps the note “Iowa total”.',
    'Publish CSV: State, Sales.',
    'Embed: State, Sales.',
    'Get the data: off.',
  ]);
  await studio.getByRole('button', { name: 'Replace data', exact: true }).click();
  await goToStep(studio, 'Visualize');
  await expect.element(chart.getByText('Iowa total', { exact: true })).toBeVisible();
  await expect.element(chart.getByText('Ohio total', { exact: true })).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
});

test('matching replacement columns keeps the next picker under the pointer', async () => {
  const { studio, columns, submit } = await review(
    'Place,Last 2023,Now 2024\nMaryland,90,110\nUtah,80,95',
  );
  const positions = () =>
    ['State', '2023', '2024'].map(
      (field) => select(columns, field).element().getBoundingClientRect().top,
    );
  await expect.element(columns).toBeVisible();
  await settleOverlays();
  const start = positions();
  await choose(studio, 'State', 'Place', columns);
  const second = positions();
  await choose(studio, '2023', 'Last 2023', columns);
  const third = positions();
  await choose(studio, '2024', 'Now 2024', columns);
  expect([second, third, positions()]).toEqual([start, start, start]);
  await expect.element(submit).toBeEnabled();
});
