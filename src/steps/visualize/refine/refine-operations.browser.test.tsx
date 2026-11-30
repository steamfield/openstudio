/** Chart Refine edits, named undo and the color field refusal. */

import { expect, test } from 'vitest';
import { newProject } from '../../../core/project';
import {
  choose,
  downloadProject,
  goToTab,
  importData,
  openSection,
  select as pickerOf,
} from '../../../test/data-step';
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
      '6 categories repeat. Choose fields that tell them apart, or set a Summary on the Data step.',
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

test('a column named __none__ can be chosen as Color by', async () => {
  const studio = await renderStudio();
  await importData(
    studio,
    'year,team,__none__,revenue\n2020,A,x,1\n2020,B,y,2\n2021,A,x,3\n2021,B,y,4',
  );
  await goToTab(studio, 'Refine');
  await openSection(studio, /^Colors\b/);
  const colors = studio.getByRole('group', { name: 'Colors', exact: true });
  await choose(studio, 'Color by', 'team', colors);
  await expect.element(pickerOf(colors, 'Color by')).toHaveTextContent('team');

  await choose(studio, 'Color by', '__none__', colors);
  await expect.element(pickerOf(colors, 'Color by')).toHaveTextContent('__none__');
  await expect.element(colors.getByRole('alert')).not.toBeInTheDocument();
  expect((await downloadProject(studio)).spec.encoding.color).toMatchObject({
    field: '__none__',
  });
});
