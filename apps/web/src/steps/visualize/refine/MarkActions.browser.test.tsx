/** The clicked bar's own actions on Refine: Highlight it, note it, and keep both on the right bar. */
import { expect, test } from 'vitest';
import { bar, selectedMark } from '../../../test/branches';
import { goToStep, goToTab } from '../../../test/data-step';
import { branchesProject } from '../../../test/fixtures/branches-projects';
import { emulateReducedMotion } from '../../../test/reduced-motion';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio } from '../../../test/visualize-step';

const NOTE = '2,000 ahead of Valley';

async function clickCentral(studio: Studio, noun: 'bar' | 'column' = 'bar') {
  await bar(studio, 'Central: 8.7k').click();
  await expect
    .element(selectedMark(studio, noun).getByText('Central', { exact: true }))
    .toBeVisible();
}

async function noteCentral(studio: Studio, noun: 'bar' | 'column' = 'bar') {
  const group = selectedMark(studio, noun);
  await group.getByRole('textbox', { name: 'Note on Central', exact: true }).fill(NOTE);
  await group.getByRole('button', { name: 'Add note to Central', exact: true }).click();
  await expectUndo(studio, `Add the note “${NOTE}”`);
}

/** The vertical middle of a drawn element, in page pixels. */
function middle(element: Element): number {
  const box = element.getBoundingClientRect();
  return box.top + box.height / 2;
}

test('Highlight Central highlights the clicked bar, not the first, and undoes and redoes alone', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await clickCentral(studio);
  const highlight = selectedMark(studio).getByRole('button', {
    name: 'Highlight Central',
    exact: true,
  });
  await highlight.click();
  await expectUndo(studio, 'Highlight Central');
  await expect.element(highlight).toBeDisabled();
  expect((await readChartDocument(studio)).encoding.color).toEqual({
    field: 'Branch',
    type: 'nominal',
    legend: null,
    highlight: ['Central'],
  });
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await readChartDocument(studio)).encoding.color).toBeUndefined();
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  expect((await readChartDocument(studio)).encoding.color).toEqual({
    field: 'Branch',
    type: 'nominal',
    legend: null,
    highlight: ['Central'],
  });
});

test('after Central is highlighted, a click on Valley offers Valley and moves the highlight', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await clickCentral(studio);
  await selectedMark(studio)
    .getByRole('button', { name: 'Highlight Central', exact: true })
    .click();
  await expectUndo(studio, 'Highlight Central');
  // Highlighted bars draw as named series, labeled with the series first, so this click selects the Valley series too.
  await bar(studio, 'Valley, Valley: 6.7k').click();
  await selectedMark(studio).getByRole('button', { name: 'Highlight Valley', exact: true }).click();
  await expectUndo(studio, 'Highlight Valley');
  expect((await readChartDocument(studio)).encoding.color).toEqual({
    field: 'Branch',
    type: 'nominal',
    legend: null,
    highlight: ['Valley'],
  });
});

test('choosing Highlight under Color by starts on the clicked bar', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await clickCentral(studio);
  await pressChoice(studio, 'Color by', 'Highlight');
  await expectUndo(studio, 'Highlight Central');
  expect((await readChartDocument(studio)).encoding.color).toEqual({
    field: 'Branch',
    type: 'nominal',
    legend: null,
    highlight: ['Central'],
  });
});

test('Add note to Central anchors the note at its value and the note follows Central when sorted', async () => {
  // Compare settled positions, independently of the bar and label entrance animations.
  await emulateReducedMotion();
  const studio = await renderStudio({ project: branchesProject() });
  await clickCentral(studio);
  await noteCentral(studio);
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: expect.any(String), type: 'text', x: 8700, y: 'Central', text: NOTE },
  ]);
  await expect
    .element(selectedMark(studio).getByRole('textbox', { name: 'Note on Central', exact: true }))
    .toHaveValue('');
  const note = preview(studio).getByText(NOTE, { exact: true });
  const central = bar(studio, 'Central: 8.7k');
  const before = { note: middle(note.element()), central: middle(central.element()) };
  expect(before.note).toBeGreaterThan(before.central);
  expect(before.note).toBeLessThan(middle(bar(studio, 'Hill: 4.2k').element()));
  await pressChoice(studio, 'Bar order', 'Value');
  await expectUndo(studio, 'Sort the bars by value, largest first');
  // The label moves up with Central, between it and the next bar. The engine
  // can change the leader angle to avoid the neighboring bars after sorting.
  const valley = bar(studio, 'Valley: 6.7k');
  await expect.poll(() => middle(central.element())).toBeLessThan(before.central);
  await expect.poll(() => middle(note.element())).toBeLessThan(before.note);
  expect(middle(note.element())).toBeGreaterThan(middle(central.element()));
  expect(middle(note.element())).toBeLessThan(middle(valley.element()));
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: expect.any(String), type: 'text', x: 8700, y: 'Central', text: NOTE },
  ]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectUndo(studio, `Add the note “${NOTE}”`);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await readChartDocument(studio)).annotations ?? []).toEqual([]);
});

test('a Column note on Central anchors the category across and the value up', async () => {
  const studio = await renderStudio({ project: branchesProject('column') });
  await clickCentral(studio, 'column');
  await noteCentral(studio, 'column');
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: expect.any(String), type: 'text', x: 'Central', y: 8700, text: NOTE },
  ]);
});

test('switching the clicked bar chart to Column keeps Central and swaps the note anchors', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await clickCentral(studio);
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Column', exact: true })
    .click();
  await goToTab(studio, 'Refine');
  await expect
    .element(selectedMark(studio, 'column').getByText('Central', { exact: true }))
    .toBeVisible();
  await noteCentral(studio, 'column');
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: expect.any(String), type: 'text', x: 'Central', y: 8700, text: NOTE },
  ]);
});

test('a clicked bar leaves the saved document untouched until an action runs', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  const before = await readDocument(studio);
  await clickCentral(studio);
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('a draft written for Central never appears on Valley', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await clickCentral(studio);
  const group = selectedMark(studio);
  await group.getByRole('textbox', { name: 'Note on Central' }).fill(NOTE);
  await expect.element(group.getByRole('button', { name: 'Add note to Central' })).toBeEnabled();
  await bar(studio, 'Valley: 6.7k').click();
  await expect.element(group.getByRole('textbox', { name: 'Note on Valley' })).toHaveValue('');
  await expect.element(group.getByRole('button', { name: 'Add note to Valley' })).toBeDisabled();
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
  await clickCentral(studio);
  await goToTab(studio, 'Layout');
  await goToTab(studio, 'Refine');
  await expect.element(group.getByRole('textbox', { name: 'Note on Central' })).toHaveValue(NOTE);
});

test('Enter adds the selected bar note and clears its draft', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await clickCentral(studio);
  const field = selectedMark(studio).getByRole('textbox', { name: 'Note on Central' });
  await field.fill(NOTE);
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, `Add the note “${NOTE}”`);
  await expect.element(field).toHaveValue('');
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: expect.any(String), type: 'text', x: 8700, y: 'Central', text: NOTE },
  ]);
});

test('highlighting a bar replaces value colors and Undo restores the full scale', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await pressChoice(studio, 'Color by', 'Value');
  const before = await readChartDocument(studio);
  await clickCentral(studio);
  await selectedMark(studio).getByRole('button', { name: 'Highlight Central' }).click();
  await expectUndo(studio, 'Highlight Central');
  expect((await readChartDocument(studio)).encoding.color).toEqual({
    field: 'Branch',
    type: 'nominal',
    legend: null,
    highlight: ['Central'],
  });
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readChartDocument(studio)).toEqual(before);
});

test('long branch names keep both actions inside the inspector with full accessible names', async () => {
  const name = 'Central library and community services at the northern district headquarters';
  const studio = await renderStudio({
    project: branchesProject('bar', [
      { Branch: 'Lake', Visits: 3200 },
      { Branch: name, Visits: 8700 },
    ]),
  });
  await bar(studio, `${name}: 8.7k`).click();
  const group = selectedMark(studio);
  await expect
    .element(group.getByRole('button', { name: `Highlight ${name}`, exact: true }))
    .toBeVisible();
  await expect
    .element(group.getByRole('button', { name: `Add note to ${name}`, exact: true }))
    .toBeVisible();
  const bounds = group.element();
  expect(bounds.scrollWidth).toBe(bounds.clientWidth);
});
