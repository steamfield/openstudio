import { expect, test } from 'vitest';
import { newProject, prepareProject } from '../../core/project';
import { renderStudio } from '../../test/studio';
import { applyButton, choose, recipe } from './data.browser';

const start = newProject({
  type: 'table',
  columns: [{ key: 'region' }, { key: 'value' }],
  data: [
    { region: 'North', value: 10 },
    { region: 'South', value: 20 },
  ],
});

test('applying a filter leaves a named undo step', async () => {
  const studio = await renderStudio({ hash: '#/data', project: start });
  const panel = recipe(studio);
  await choose(studio, 'Filter field', 'region', panel);
  await choose(studio, 'Keep value', 'North', panel);
  await applyButton(studio).click();

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Filter to region North');
  await undo.click();
  await expect
    .element(studio.getByRole('button', { name: 'Redo', exact: true }))
    .toHaveAccessibleDescription('Filter to region North');
});

test('a recipe managed entirely in Columns has no removal control in Data', async () => {
  const project = prepareProject(start, [
    {
      id: 'north',
      owner: 'columns',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'region', op: 'equals', value: 'North' }],
    },
  ]);
  const studio = await renderStudio({ hash: '#/data', project });
  const panel = recipe(studio);
  await expect
    .element(panel.getByText('Filter · Managed in Columns', { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: /remove|clear|restore/i }))
    .not.toBeInTheDocument();
});
