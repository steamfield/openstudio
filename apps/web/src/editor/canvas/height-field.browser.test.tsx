/** Saved height through the real toolbar, renderer and history. */
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { rates, ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { loadGeography } from '@openstudio/geography/load';
import { expect, test } from 'vitest';
import { expectUndo, typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { preview, readDocument } from '../../test/visualize-step';

test('typing and clearing height updates the whole figure and the exact undo labels', async () => {
  const studio = await renderStudio({ project: newProject(rates) });
  const before = await readDocument(studio);
  const paper = await preview(studio).findElement();
  if (!(paper instanceof HTMLElement)) throw new Error('Expected HTML paper');
  const original = paper.offsetHeight;
  await typeNumber(studio, 'Chart height in pixels', '600');
  await expect.poll(() => [paper.offsetWidth, paper.offsetHeight]).toEqual([768, 600]);
  await expectUndo(studio, 'Set chart height');
  expect(await readDocument(studio)).toEqual({ ...before, height: 600 });
  await studio.getByRole('button', { name: 'Clear height', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(original);
  await expectUndo(studio, 'Reset chart height');
  expect(await readDocument(studio)).toEqual(before);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(600);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(original);
  await expect
    .element(studio.getByRole('textbox', { name: 'Chart height in pixels' }))
    .toHaveValue('');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('Auto restores the original grow layout after a fixed height', async () => {
  const studio = await renderStudio({
    // The sample’s original multi-series layout must return when Auto clears the saved height.
    project: newProject({ ...revenueSpec, chromeLayout: 'grow' }),
  });
  const paper = await preview(studio).findElement();
  if (!(paper instanceof HTMLElement)) throw new Error('Expected HTML paper');
  await expect.poll(() => paper.offsetHeight).toBeGreaterThan(0);
  const original = paper.offsetHeight;
  const before = await readDocument(studio);
  await typeNumber(studio, 'Chart height in pixels', '600');
  await expect.poll(() => paper.offsetHeight).not.toBe(original);
  expect(await readDocument(studio)).toEqual({ ...before, height: 600 });
  await typeNumber(studio, 'Chart height in pixels', '');
  await expect.poll(() => paper.offsetHeight).toBe(original);
  expect(await readDocument(studio)).toEqual(before);
});

test('height clamps whole pixels to the limits and small multiples use their higher minimum', async () => {
  const studio = await renderStudio({
    project: newProject({
      ...rates,
      encoding: { ...rates.encoding, facet: { field: 'Company', type: 'nominal' } },
    }),
  });
  const paper = await preview(studio).findElement();
  if (!(paper instanceof HTMLElement)) throw new Error('Expected HTML paper');
  for (const [typed, expected] of [
    ['1', 320],
    ['2500', 2400],
    ['600.4', 600],
  ] as const) {
    await typeNumber(studio, 'Chart height in pixels', typed);
    await expect
      .element(studio.getByRole('textbox', { name: 'Chart height in pixels' }))
      .toHaveValue(String(expected));
    await expect.poll(() => paper.offsetHeight).toBe(expected);
  }
});

test('a table explains its disabled height and has only the width handle', async () => {
  const studio = await renderStudio({ project: newProject(ratesTable) });
  await expect
    .element(studio.getByRole('textbox', { name: 'Chart height in pixels' }))
    .toBeDisabled();
  await expect
    .element(studio.getByRole('textbox', { name: 'Chart height in pixels' }))
    .toHaveAccessibleDescription('Tables grow with their rows.');
  await expect
    .element(studio.getByRole('separator', { name: 'Chart width', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('separator', { name: 'Chart height', exact: true }))
    .not.toBeInTheDocument();
});

test('a map accepts a saved height instead of the automatic map host height', async () => {
  const states = await loadGeography('us-states');
  const result = applyOperation(
    newChartFromText('State,Rate\nTexas,4.2\nOhio,3.1'),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
    { now: () => 0, newId: () => 'id', geography: () => states },
  );
  if (!result.ok) throw new Error(result.message);
  const studio = await renderStudio({ project: result.project });
  const paper = await preview(studio).findElement();
  if (!(paper instanceof HTMLElement)) throw new Error('Expected HTML paper');
  await expect.poll(() => paper.offsetHeight).toBe(500);
  const before = await readDocument(studio);
  await typeNumber(studio, 'Chart height in pixels', '600');
  await expect.poll(() => [paper.offsetWidth, paper.offsetHeight]).toEqual([768, 600]);
  expect(await readDocument(studio)).toEqual({ ...before, height: 600 });
  await studio.getByRole('button', { name: 'Clear height', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(500);
});
