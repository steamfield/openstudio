/** Chart Refine edits, named undo and the color field refusal. */

import { expect, test } from 'vitest';
import { newProject } from '../../../core/project';
import {
  choose,
  downloadProject,
  goToTab,
  importData,
  select as pickerOf,
} from '../../../test/data-step';
import { rates } from '../../../test/fixtures/phase-3-projects';
import { renderStudio } from '../../../test/studio';
import { readDocument } from '../../../test/visualize-step';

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

  await goToTab(studio, 'Chart type');
  await choose(studio, 'Group by', 'None');
  const columns = studio.getByRole('tabpanel', { name: 'Chart type', exact: true });
  await expect
    .element(columns.getByRole('alert'))
    .toMatchTextContent('6 categories repeat. Sum them, average them, or show a table.');
  await expect.element(undo).toBeDisabled();
  expect(await readDocument(studio)).toEqual(before);
});

test('splitting by company clears the color field refusal', async () => {
  const studio = await renderStudio();
  await goToTab(studio, 'Chart type');
  const columns = studio.getByRole('tabpanel', { name: 'Chart type', exact: true });
  const alert = columns.getByRole('alert');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });

  await choose(studio, 'Group by', 'None');
  await expect.element(alert).toBeVisible();

  (
    await studio.getByRole('switch', { name: 'Small multiples', exact: true }).findElement()
  ).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(undo).toHaveAccessibleDescription('Split into small multiples');
  await expect.element(alert).not.toBeInTheDocument();

  await undo.click();
  await expect.element(undo).toBeDisabled();
  await expect.element(alert).not.toBeInTheDocument();

  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  const beforeRefusal = await readDocument(studio);
  await goToTab(studio, 'Chart type');
  await choose(studio, 'Group by', 'None');
  await expect
    .element(alert)
    .toMatchTextContent('6 categories repeat. Sum them, average them, or show a table.');
  await expect.element(undo).toHaveAccessibleDescription('Split into small multiples');
  expect(await readDocument(studio)).toEqual(beforeRefusal);
});

test('a series with an empty name still has an undoable color', async () => {
  const project = newProject({
    ...rates,
    data: rates.data.map((row) => ({ ...row, Company: row.Company === 'Acme' ? '' : row.Company })),
  });
  const studio = await renderStudio({ project });
  const swatch = studio.getByRole('textbox', { name: 'Blank series color', exact: true });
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
  await goToTab(studio, 'Chart type');
  const columns = studio.getByRole('tabpanel', { name: 'Chart type', exact: true });
  await choose(studio, 'Group by', 'team', columns);
  await expect.element(pickerOf(columns, 'Group by')).toHaveTextContent('team');

  await choose(studio, 'Group by', '__none__', columns);
  await expect.element(pickerOf(columns, 'Group by')).toHaveTextContent('__none__');
  await expect.element(columns.getByRole('alert')).not.toBeInTheDocument();
  expect((await downloadProject(studio)).spec.encoding.color).toMatchObject({
    field: '__none__',
  });
});
