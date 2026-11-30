/** Named undo steps for gallery, Columns and suggestion changes. */
import { expect, test } from 'vitest';
import { newProject } from '../../../core/project';
import { rates } from '../../../test/fixtures/phase-3-projects';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, select } from '../../../test/visualize-step';

test('choosing Line from the gallery leaves a named undo step', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/chart-type',
    project: newProject({
      ...rates,
      mark: 'area',
      encoding: { ...rates.encoding, y: { ...rates.encoding.y, stack: null } },
    }),
  });
  const gallery = studio.getByRole('grid', { name: 'Lines and areas', exact: true });
  const line = gallery.getByRole('row', { name: 'Line', exact: true });
  await line.click();
  await expect.element(line).toHaveAttribute('aria-selected', 'true');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Line');
  await undo.click();
  await expect
    .element(gallery.getByRole('row', { name: 'Area', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
});

test('changing Values leaves a named undo step and restores the earlier encoding', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project: newProject(rates) });
  const before = await readDocument(studio);
  await select(studio, /\bValues$/, 'Revenue');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show Revenue as values');
  expect(await readDocument(studio)).toMatchObject({ encoding: { y: { field: 'Revenue' } } });
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});

test('pressing a suggestion applies the selected Columns with its undo label and moves In use', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project: newProject(rates) });
  await select(studio, /\bValues$/, 'Revenue');
  const before = await readDocument(studio);
  const suggestions = studio.getByRole('grid', { name: 'Suggested for your data', exact: true });
  const line = suggestions.getByRole('row', { name: 'Line', exact: true });
  const area = suggestions.getByRole('row', { name: 'Area', exact: true });
  await expect.element(line.getByText('In use', { exact: true })).toBeVisible();
  await area.click();
  await expect.element(area.getByText('In use', { exact: true })).toBeVisible();
  await expect.element(line.getByText('In use', { exact: true })).not.toBeInTheDocument();
  await expect.element(suggestions.getByText('In use', { exact: true })).toHaveLength(1);
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Lines and areas', exact: true })
        .getByRole('row', { name: 'Area', exact: true }),
    )
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Area chart showing/ }))
    .toBeVisible();
  const after = await readDocument(studio);
  expect(after).toMatchObject({
    mark: 'area',
    encoding: { x: { field: 'Year' }, y: { field: 'Revenue' }, color: { field: 'Company' } },
  });
  expect(after.chrome).toEqual(before.chrome);
  expect(after.data).toEqual(before.data);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Area');
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(line.getByText('In use', { exact: true })).toBeVisible();
});

test('choosing the type already In use records no undo step', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type' });
  const before = await readDocument(studio);
  await studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Line', exact: true })
    .click();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});
