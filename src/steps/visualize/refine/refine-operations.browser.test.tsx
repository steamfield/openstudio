/** Chart Refine edits, named undo and the color field refusal. */

import { expect, test } from 'vitest';
import { newProject } from '../../../core/project';
import { rates } from '../../../test/fixtures/phase-3-projects';
import { renderStudio } from '../../../test/studio';
import { readDocument, select } from '../../../test/visualize-step';

test('showing the horizontal axis leaves a named undo step', async () => {
  const studio = await renderStudio({ project: newProject(rates) });
  const horizontal = studio.getByRole('group', { name: 'Horizontal axis', exact: true });
  const axis = horizontal.getByRole('checkbox', { name: 'Show axis', exact: true });
  await expect.element(axis).not.toBeChecked();
  (await axis.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(axis).toBeChecked();

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show the horizontal axis');
  await undo.click();
  await expect.element(axis).not.toBeChecked();
});

test('refusing one color keeps the chart and leaves Undo disabled', async () => {
  const studio = await renderStudio();
  const before = await readDocument(studio);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();

  await select(studio, /Color by$/, 'One color');
  const colors = studio.getByRole('group', { name: 'Colors', exact: true });
  await expect
    .element(colors.getByRole('alert'))
    .toHaveTextContent(
      'Several observations share a category and series. Use Data to filter or summarize, or choose Table to show every row.',
    );
  await expect.element(undo).toBeDisabled();
  expect(await readDocument(studio)).toEqual(before);
});

test('splitting by company clears the color field refusal', async () => {
  const studio = await renderStudio();
  const colors = studio.getByRole('group', { name: 'Colors', exact: true });
  const alert = colors.getByRole('alert');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });

  await select(studio, /Color by$/, 'One color');
  await expect.element(alert).toBeVisible();

  await select(studio, /Small multiples$/, 'company');
  await expect.element(undo).toHaveAccessibleDescription('Split into small multiples by company');
  await expect.element(alert).not.toBeInTheDocument();

  await undo.click();
  await expect.element(undo).toBeDisabled();
  await expect.element(alert).not.toBeInTheDocument();

  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await select(studio, /Color by$/, 'One color');
  await expect.element(undo).toHaveAccessibleDescription('Use one color');
  await expect.element(alert).not.toBeInTheDocument();
});

test('a series with an empty name still has an undoable color', async () => {
  const project = newProject({
    ...rates,
    data: rates.data.map((row) => ({ ...row, Company: row.Company === 'Acme' ? '' : row.Company })),
  });
  const studio = await renderStudio({ project });
  const swatch = studio.getByRole('textbox', { name: 'Color for', exact: true });
  const original = await readDocument(studio);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();

  const edited = `#${'123456'}`;
  await swatch.fill(edited);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(undo).toHaveAccessibleDescription(`Set the blank series color to ${edited}`);
  await expect.element(swatch).toHaveValue(edited);
  await undo.click();
  expect(await readDocument(studio)).toEqual(original);
});
