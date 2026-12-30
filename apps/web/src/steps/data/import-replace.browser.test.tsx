/** Reviewing a replacement in Data before accepting or cancelling it. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { openStore } from '../../store/open-store';
import { paste } from '../../test/clipboard';
import { choose, downloadProject, select } from '../../test/data-step';
import { openedChartId } from '../../test/opened-chart-id';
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

test('changing pasted rows with the same headings invalidates a reviewed year and its mapping', async () => {
  const { studio, dialog, submit, columns, decision } = await review(nextYear);
  await choose(studio, '2024', '2025', columns);
  await decision.getByText('Keep 2024', { exact: true }).click();
  await expect.element(submit).toBeEnabled();
  await dialog
    .getByRole('textbox', { name: 'Or paste data' })
    .fill(nextYear.replace('109500', '110200'));
  await expect.element(select(columns, '2024')).toHaveTextContent('Choose replacement column');
  await expect.element(submit).toBeDisabled();
  await choose(studio, '2024', '2025', columns);
  await expect
    .element(
      dialog
        .getByRole('table', { name: 'Sample from 2025' })
        .getByRole('cell', { name: '110,200' }),
    )
    .toBeVisible();
  await expect.element(submit).toBeDisabled();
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
