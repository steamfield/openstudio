/** Source validation, recipe ownership and JSON edits through the rendered editor. */

import { expect, test } from 'vitest';
import { newProject, prepareProject } from '../../core/project';
import type { RecipeStep } from '../../core/recipe/types';
import { applyButton, choose, documentAction, recipe, showData } from '../../test/data-step';
import { renderStudio } from '../../test/studio';

const regionalData = newProject({
  type: 'table',
  columns: [{ key: 'region' }, { key: 'value' }],
  data: [
    { region: 'North', value: 10 },
    { region: 'South', value: 20 },
  ],
  chrome: { title: 'Regional data' },
});
const northFilter = {
  id: 'north',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'region', op: 'equals', value: 'North' }],
} satisfies RecipeStep;

test('JSON refuses interval metadata that would make a filtered project unreadable', async () => {
  const start = newProject({
    ...regionalData.spec,
    data: [
      { region: 'North', value: 10, lower: 9, upper: 11 },
      { region: 'South', value: 20, lower: 22, upper: 21 },
    ],
  });
  const project = prepareProject(start, [northFilter]);
  const studio = await renderStudio({ project });
  await documentAction(studio, 'View JSON');
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document' });
  const editor = dialog.getByRole('textbox', { name: 'JSON spec' });
  const edited = JSON.stringify({
    ...project.spec,
    fields: { value: { type: 'number', interval: { lower: 'lower', upper: 'upper' } } },
  });
  await editor.fill(edited);
  await dialog.getByRole('button', { name: 'Apply document' }).click();
  await expect
    .element(dialog.getByText('The project field metadata is invalid.', { exact: true }))
    .toBeVisible();
  await expect.element(editor).toHaveValue(edited);
});

test.each([
  { recipeActive: 'with', steps: [northFilter] },
  { recipeActive: 'without', steps: [] },
])('JSON accepts reordered row keys $recipeActive a recipe', async ({ steps }) => {
  const project = prepareProject(regionalData, steps);
  const studio = await renderStudio({ project });
  await documentAction(studio, 'View JSON');
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document' });
  await dialog.getByRole('textbox', { name: 'JSON spec' }).fill(
    JSON.stringify({
      ...project.spec,
      data: project.spec.data.map(({ region, value }) => ({ value, region })),
      chrome: { title: 'Regional totals' },
    }),
  );
  await dialog.getByRole('button', { name: 'Apply document' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('link', { name: 'Visualize', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect
    .element(studio.getByRole('button', { name: 'Regional totals, document menu', exact: true }))
    .toBeVisible();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Edit the JSON');
  await undo.click();
  await expect
    .element(studio.getByRole('button', { name: 'Regional data, document menu', exact: true }))
    .toBeVisible();
});

test('applying All rows removes only the visible filter until the author restores all rows', async () => {
  const start = newProject({
    ...regionalData.spec,
    data: [
      { region: 'North', value: 10, status: 'verified' },
      { region: 'North', value: 20, status: 'verified' },
      { region: 'South', value: 10, status: 'verified' },
    ],
  });
  const project = prepareProject(start, [
    northFilter,
    {
      ...northFilter,
      id: 'saved-filter',
      conditions: [
        { column: 'value', op: 'equals', value: '10' },
        { column: 'status', op: 'equals', value: 'verified' },
      ],
    },
  ]);
  const studio = await renderStudio({ hash: '#/data', project });
  await showData(studio, 'Prepared data');
  const rows = studio.getByRole('table').getByRole('row');
  await expect.element(rows.last()).toHaveAccessibleName('North 10 verified');
  const panel = recipe(studio);
  await choose(studio, 'Filter field', 'All rows', panel);
  await applyButton(studio).click();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Remove the filter');
  await expect.poll(() => rows.elements().length).toBe(3);
  await expect.element(rows.nth(1)).toHaveAccessibleName('North 10 verified');
  await expect.element(rows.nth(2)).toHaveAccessibleName('South 10 verified');

  await panel.getByRole('button', { name: 'Restore all source rows', exact: true }).click();
  await expect.element(undo).toHaveAccessibleDescription('Restore all source rows');
  await expect.poll(() => rows.elements().length).toBe(4);
  await expect.element(rows.nth(1)).toHaveAccessibleName('North 10 verified');
  await expect.element(rows.nth(2)).toHaveAccessibleName('North 20 verified');
  await expect.element(rows.nth(3)).toHaveAccessibleName('South 10 verified');
});
