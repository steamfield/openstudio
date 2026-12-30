import { applied } from '@openstudio/core/operations/social-layout.test-support';
import { newProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { expect, test } from 'vitest';
import { addTypedNote } from '../../test/annotate-step';
import { downloadProject, goToStep, goToTab, preview, type Studio } from '../../test/data-step';
import { documentTrigger } from '../../test/document-menu';
import { cell, editCell, expectCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';
import { pressSample } from '../../test/visualize-step';

const TITLE = 'Two countries, more than a billion people each';
const sample = newProject(
  structuredClone(referencePatterns.find(({ id }) => id === 'ranking')!.spec),
);

async function openSample() {
  const studio = await renderStudio({ hash: '#/data' });
  await pressSample(studio, 'A clear comparison');
  await expect
    .element(studio.getByRole('button', { name: `${TITLE}, document menu`, exact: true }))
    .toBeVisible();
  await goToStep(studio, 'Data');
  await expectCell(studio, 'country', 1, 'India');
  return studio;
}

function undo(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

function notice(studio: Studio) {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

test("Editing a sample's key column saves the new value", async () => {
  const studio = await openSample();
  await cell(studio, 'country', 1).dblClick();
  await studio.getByRole('textbox', { name: 'country, row 1', exact: true }).fill('Canada');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(cell(studio, 'country', 1)).toHaveFocus();
  await expectCell(studio, 'country', 1, 'Canada');
  await expect.element(undo(studio)).toHaveAccessibleDescription('Edit country, row 1');
  await expect.element(notice(studio)).not.toBeInTheDocument();
  expect((await downloadProject(studio)).source).toEqual([
    { ...sample.source[0], country: 'Canada' },
    ...sample.source.slice(1),
  ]);
  await undo(studio).click();
  await expectCell(studio, 'country', 1, 'India');
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expectCell(studio, 'country', 1, 'Canada');
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Back to all charts', exact: true }).click();
  await studio.getByRole('link', { name: TITLE, exact: true }).click();
  await goToStep(studio, 'Data');
  await expectCell(studio, 'country', 1, 'Canada');
  await editCell(studio, 'population', 1, '40000000');
  await expect.element(cell(studio, 'population', 1)).toHaveFocus();
});

test('Adding a row to a sample leaves its key column empty', async () => {
  const studio = await openSample();
  await studio
    .getByRole('grid', { name: 'Data editor', exact: true })
    .getByRole('button', { name: 'Row 1. Open row menu', exact: true })
    .click();
  await studio
    .getByRole('menu')
    .getByRole('menuitem', { name: 'Insert row below', exact: true })
    .click();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Add a row');
  await expectCell(studio, 'country', 2, '');
  const added = await downloadProject(studio);
  expect(added.sourceKey).toBe('country');
  expect(added.sourceFields._rowId).toEqual({ type: 'text', role: 'identity' });
  expect(added.source.map(({ _rowId: _id, ...row }: Record<string, unknown>) => row)).toEqual([
    sample.source[0],
    { country: null, population: null },
    ...sample.source.slice(1),
  ]);
  await editCell(studio, 'population', 2, '40000000');
  await editCell(studio, 'country', 2, 'Canada');
  await expect.element(undo(studio)).toHaveAccessibleDescription('Edit country, row 2');
  expect((await downloadProject(studio)).source).toEqual([
    added.source[0],
    { ...added.source[1], country: 'Canada', population: 40_000_000 },
    ...added.source.slice(2),
  ]);
});

test('A duplicate key edit is refused with the reason', async () => {
  const studio = await openSample();
  await editCell(studio, 'country', 1, 'China');
  const warning = notice(studio).getByRole('status');
  await expect
    .element(warning.getByText('Another row already uses “China”.', { exact: true }))
    .toBeVisible();
  await expect
    .element(warning.getByText('Each country must be different.', { exact: true }))
    .toBeVisible();
  await expectCell(studio, 'country', 1, 'India');
  await expectCell(studio, 'country', 2, 'China');
  await expect.element(undo(studio)).toBeDisabled();
  expect((await downloadProject(studio)).source).toEqual(sample.source);
});

test('A duplicate dotted key stays together in the refusal title', async () => {
  const studio = await openSample();
  await editCell(studio, 'country', 2, 'St. Louis');
  const before = await downloadProject(studio);
  await editCell(studio, 'country', 1, 'St. Louis');
  const warning = notice(studio).getByRole('status');
  await expect
    .element(warning.getByText('Another row already uses “St. Louis”.', { exact: true }))
    .toBeVisible();
  await expect
    .element(warning.getByText('Each country must be different.', { exact: true }))
    .toBeVisible();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Edit country, row 2');
  expect(await downloadProject(studio)).toEqual(before);
});

test('A note at a row’s population still renders after its country changes', async () => {
  const studio = await openSample();
  await goToStep(studio, 'Visualize');
  await goToTab(studio, 'Annotate');
  await addTypedNote(studio, { kind: 'Line', anchors: ['1463000000'], text: 'Largest population' });
  const note = preview(studio).getByText('Largest population', { exact: true });
  await expect.element(note).toBeVisible();
  const before = (await downloadProject(studio)).spec.annotations;
  await goToStep(studio, 'Data');
  await editCell(studio, 'country', 1, 'Canada');
  await expect.element(undo(studio)).toHaveAccessibleDescription('Edit country, row 1');
  await goToStep(studio, 'Visualize');
  await expect
    .element(preview(studio).getByRole('img').getByText('Canada', { exact: true }))
    .toBeVisible();
  await expect.element(note).toBeVisible();
  expect((await downloadProject(studio)).spec.annotations).toEqual(before);
});

async function rowAction(studio: Studio, row: number, action: string) {
  await studio
    .getByRole('grid', { name: 'Data editor', exact: true })
    .getByRole('button', { name: `Row ${row}. Open row menu`, exact: true })
    .click();
  await studio.getByRole('menu').getByRole('menuitem', { name: action, exact: true }).click();
}

test('Deleting a row in a sample keeps the other rows', async () => {
  const studio = await openSample();
  await rowAction(studio, 1, 'Delete row');
  await expect.element(undo(studio)).toHaveAccessibleDescription('Delete row 1');
  expect((await downloadProject(studio)).source).toEqual(sample.source.slice(1));
  await undo(studio).click();
  expect((await downloadProject(studio)).source).toEqual(sample.source);
});

test('Adding a row to a sample, then deleting it, works', async () => {
  const studio = await openSample();
  await rowAction(studio, 1, 'Insert row below');
  await expectCell(studio, 'country', 2, '');
  await expect.element(undo(studio)).toHaveAccessibleDescription('Add a row');
  const inserted = await downloadProject(studio);
  await rowAction(studio, 2, 'Delete row');
  await expect.element(undo(studio)).toHaveAccessibleDescription('Delete row 2');
  expect((await downloadProject(studio)).source).toEqual(
    inserted.source.filter((_: unknown, index: number) => index !== 1),
  );
  await undo(studio).click();
  expect((await downloadProject(studio)).source).toEqual(inserted.source);
  await undo(studio).click();
  const restored = await downloadProject(studio);
  expect(restored.source).toEqual(sample.source);
  expect(restored.sourceFields).toEqual(sample.sourceFields);
  expect(restored.sourceKey).toBe(sample.sourceKey);
});

test("Filter rows offers a sample's key column before any row is added", async () => {
  const studio = await openSample();
  await studio.getByRole('button', { name: 'Filter rows', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Filter rows' });
  await dialog
    .getByRole('group', { name: 'Condition 1', exact: true })
    .getByRole('button', { name: /Column/ })
    .click();
  const options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options.first()).toBeVisible();
  expect(options.elements().map((option) => option.textContent)).toEqual(
    Object.keys(sample.source[0]),
  );
});

test('Two empty rows can be filled before undoing all six edits', async () => {
  const studio = await openSample();
  const before = await downloadProject(studio);
  for (const row of [1, 2]) {
    await rowAction(studio, row, 'Insert row below');
    await expect.element(undo(studio)).toHaveAccessibleDescription('Add a row');
    await expectCell(studio, 'country', row + 1, '');
  }
  for (const [row, country, population] of [
    [2, 'Canada', '40000000'],
    [3, 'Mexico', '130000000'],
  ] as const) {
    await editCell(studio, 'country', row, country);
    await editCell(studio, 'population', row, population);
  }
  await goToStep(studio, 'Visualize');
  const chart = preview(studio).getByRole('img');
  for (const country of ['Canada', 'Mexico'])
    await expect.element(chart.getByText(country, { exact: true })).toBeVisible();
  for (let step = 0; step < 6; step++) await undo(studio).click();
  expect(await downloadProject(studio)).toEqual(before);
});

test('An unfinished row leaves the original bar labels in the preview', async () => {
  const studio = await openSample();
  await goToStep(studio, 'Visualize');
  const chart = preview(studio).getByRole('img');
  await expect.element(chart.getByText('India', { exact: true })).toBeVisible();
  const labels = chart.element().textContent;
  await goToStep(studio, 'Data');
  await rowAction(studio, 1, 'Insert row below');
  await expectCell(studio, 'country', 2, '');
  await goToStep(studio, 'Visualize');
  await expect.element(chart.getByText('India', { exact: true })).toBeVisible();
  expect(chart.element().textContent).toEqual(labels);
});

test('Correcting a country keeps its text note and highlighted bar together', async () => {
  const project = applied(sample, [
    { name: 'colors.setHighlight', input: { values: ['India'] } },
    {
      name: 'annotation.add',
      input: { draft: { kind: 'text', x: '1463000000', y: 'India', text: 'Largest' } },
    },
  ]);
  const studio = await renderStudio({ project });
  const note = preview(studio).getByText('Largest', { exact: true });
  await expect.element(note).toBeVisible();
  const before = await downloadProject(studio);
  await goToStep(studio, 'Data');
  await editCell(studio, 'country', 1, 'Bharat');
  await expect.element(undo(studio)).toHaveAccessibleDescription('Edit country, row 1');
  await goToStep(studio, 'Visualize');
  await expect
    .element(preview(studio).getByRole('img').getByText('Bharat', { exact: true }))
    .toBeVisible();
  await expect.element(note).toBeVisible();
  const edited = await downloadProject(studio);
  const rename = (rows: object[]) => [{ ...rows[0], country: 'Bharat' }, ...rows.slice(1)];
  const { encoding, annotations, data } = before.spec;
  expect(edited).toEqual({
    ...before,
    source: rename(before.source),
    spec: {
      ...before.spec,
      data: rename(data),
      annotations: [{ ...annotations[0], y: 'Bharat' }],
      encoding: { ...encoding, color: { ...encoding.color, highlight: ['Bharat'] } },
    },
  });
  await undo(studio).click();
  expect(await downloadProject(studio)).toEqual(before);
});
