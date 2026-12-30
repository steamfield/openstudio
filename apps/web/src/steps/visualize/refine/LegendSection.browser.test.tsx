/** Legend position, visibility and automatic endpoint-label guidance. */
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, test } from 'vitest';
import { readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { readDocument } from '../../../test/visualize-step';

test('Top and Hidden each write one named legend edit', async () => {
  const studio = await renderStudio();
  await studio
    .getByRole('radiogroup', { name: 'Legend position', exact: true })
    .getByText('Top', { exact: true })
    .click();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Move the legend to the top');
  expect(await readDocument(studio)).toMatchObject({ legend: { position: 'top' } });
  await studio
    .getByRole('radiogroup', { name: 'Legend shown', exact: true })
    .getByText('Hidden', { exact: true })
    .click();
  await expect.element(undo).toHaveAccessibleDescription('Hide the legend');
  expect(await readDocument(studio)).toMatchObject({ legend: { position: 'top', show: false } });
  await undo.click();
  expect((await readChartDocument(studio)).legend).toEqual({ position: 'top' });
});
test('automatic legend guidance disappears when the legend is explicitly shown', async () => {
  const studio = await renderStudio({
    project: newProject({ ...revenueSpec, endpointLabels: { maxSeries: 1 } }),
  });
  await expect
    .element(studio.getByRole('group', { name: 'Chart legend', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText(/Hidden while endpoint labels/)).not.toBeInTheDocument();
  const help = studio.getByText('Choose Shown to keep the legend alongside line labels.', {
    exact: true,
  });
  await expect.element(help).toBeVisible();
  await studio
    .getByRole('radiogroup', { name: 'Legend shown', exact: true })
    .getByText('Shown', { exact: true })
    .click();
  await expect.element(help).not.toBeInTheDocument();
});
