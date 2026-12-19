/** Repeat recovery for saved projects opened through the library. */

import { newProject, serializeProject } from '@openstudio/core/project';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { downloadProject } from '../../test/data-step';
import { renderStudio } from '../../test/studio';
import type { Studio } from '../../test/visualize-step';

async function openSavedChart(studio: Studio, repeats: boolean) {
  // A saved chart can contain repeats that chartType.choose refuses, with its own identity column.
  const project = newProject({
    mark: 'bar',
    data: dataTable([
      { id: 'north-1', Region: 'North', Value: 10 },
      { id: 'north-2', Region: repeats ? 'North' : 'East', Value: 30 },
      { id: 'south-1', Region: 'South', Value: 20 },
    ]).rows,
    fields: { id: { type: 'text', role: 'identity' } },
    encoding: {
      key: { field: 'id', type: 'nominal' },
      x: { field: 'Value', type: 'quantitative' },
      y: { field: 'Region', type: 'nominal' },
    },
    chrome: { title: 'Saved regional values', source: 'Regional returns' },
  });
  const button = studio.getByRole('button', { name: 'Import projects', exact: true });
  await expect.element(button).toBeEnabled();
  const rail = await studio.getByRole('navigation', { name: 'Library' }).findElement();
  const input = rail.querySelector('input[type=file]');
  if (!input) throw new Error('Import projects is missing its file input.');
  input.addEventListener('click', (event) => event.preventDefault(), { once: true });
  await button.click();
  await studio.userEvent.upload(input, [
    new File([serializeProject(project)], 'regional-values.studio.json', {
      type: 'application/json',
    }),
  ]);
  await studio.getByRole('link', { name: 'Saved regional values', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Chart preview', exact: true }))
    .toBeVisible();
}

test('a saved file with repeats shows the banner and Sum clears it', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await openSavedChart(studio, true);
  const canvas = studio.getByRole('main', { name: 'Canvas', exact: true });
  const sentence = canvas.getByText(
    '1 category repeats. Sum them, average them, or show a table.',
    { exact: true },
  );
  await expect.element(sentence).toBeVisible();
  for (const name of ['Sum', 'Average', 'Show a table'])
    await expect.element(canvas.getByRole('button', { name, exact: true })).toBeVisible();
  const before = await downloadProject(studio);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await canvas.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect.element(sentence).not.toBeInTheDocument();
  for (const name of ['Sum', 'Average', 'Show a table'])
    await expect.element(canvas.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  const after = await downloadProject(studio);
  expect(after.chartType).toBe('bar');
  expect(after.source).toEqual(before.source);
  expect(after.spec.chrome).toEqual(before.spec.chrome);
  expect(
    after.spec.data.map(({ Region, Value }: { Region: string; Value: number }) => ({
      Region,
      Value,
    })),
  ).toEqual([
    { Region: 'North', Value: 40 },
    { Region: 'South', Value: 20 },
  ]);
  expect(after.recipe.map(({ id: _id, ...step }: { id: string }) => step)).toEqual([
    { owner: 'data', kind: 'summarize', groupby: ['Region'], field: 'Value', op: 'sum' },
  ]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Sum repeated categories');
  await undo.click();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(sentence).toBeVisible();
  await expect.element(undo).toBeDisabled();
});

test('a saved file with unique categories keeps its chart and offers no repeat fixes', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await openSavedChart(studio, false);
  const before = await downloadProject(studio);
  expect(before.chartType).toBe('bar');
  expect(before.spec.data).toEqual([
    { id: 'north-1', Region: 'North', Value: 10 },
    { id: 'north-2', Region: 'East', Value: 30 },
    { id: 'south-1', Region: 'South', Value: 20 },
  ]);
  const canvas = studio.getByRole('main', { name: 'Canvas', exact: true });
  await expect.element(canvas.getByText(/categor(?:y|ies) repeats?\./)).not.toBeInTheDocument();
  for (const name of ['Sum', 'Average', 'Show a table'])
    await expect.element(canvas.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});
