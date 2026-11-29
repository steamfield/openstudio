/** The undo history for changes made in the Chart type tab. */
import { expect, test } from 'vitest';
import { newProject } from '../../../core/project';
import { rates } from '../../../test/fixtures/phase-3-projects';
import { renderStudio } from '../../../test/studio';
import { readDocument, select } from '../../../test/visualize-step';

test('choosing Lines from the gallery leaves a named undo step', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/chart-type',
    project: newProject({ ...rates, mark: 'area' }),
  });
  const gallery = studio.getByRole('group', { name: 'Lines and areas', exact: true });
  const lines = gallery.getByRole('button', { name: 'Lines', exact: true });
  await lines.click();
  await expect.element(lines).toHaveAttribute('aria-pressed', 'true');

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Lines');
  await undo.click();
  await expect
    .element(gallery.getByRole('button', { name: 'Area', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
});

test('applying field roles leaves a named undo step and restores the earlier encoding', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project: newProject(rates) });
  const before = await readDocument(studio);
  await select(studio, /Vertical field$/, 'Revenue');
  await studio.getByRole('button', { name: 'Apply composition', exact: true }).click();

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Plot Year across and Revenue up as Lines');
  expect(await readDocument(studio)).toMatchObject({ encoding: { y: { field: 'Revenue' } } });
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});

test('applying a suggestion uses the selected measure and leaves a named undo step', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project: newProject(rates) });
  const before = await readDocument(studio);
  await select(studio, /What do you want to show\?$/, 'Change over time');
  await select(studio, /\bDate$/, 'Year');
  await select(studio, /\bMeasure$/, 'Revenue');
  await select(studio, /Series \(optional\)$/, 'Company');
  const suggestion = studio
    .getByRole('group', { name: 'Suggested for your data', exact: true })
    .getByRole('button', { name: 'Give every series its own space', exact: true });
  await suggestion.click();

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Use the suggestion “Give every series its own space”');
  expect(await readDocument(studio)).toMatchObject({
    encoding: { x: { field: 'Year' }, y: { field: 'Revenue' }, facet: { field: 'Company' } },
  });
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});
