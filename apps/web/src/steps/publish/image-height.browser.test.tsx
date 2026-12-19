/** Chart size measures the actual preview width and saved height. */
import { newProject } from '@openstudio/core/project';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import { pressChoice, typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { goToStep, preview } from '../../test/visualize-step';

test('Chart size follows a saved height and the true Desktop preview width', async () => {
  const studio = await renderStudio({ project: newProject(rates) });
  await typeNumber(studio, 'Chart height in pixels', '600');
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await pressChoice(studio, 'Preview width', 'Desktop');
  const paper = await preview(studio).findElement();
  if (!(paper instanceof HTMLElement)) throw new Error('Expected HTML paper');
  await expect.poll(() => [paper.offsetWidth, paper.offsetHeight]).toEqual([1280, 600]);
  await goToStep(studio, 'Publish');
  await pressChoice(studio, 'Scale', '1x');
  const image = studio.getByRole('group', { name: 'Image export', exact: true });
  await expect.element(image.getByText('1280 by 600 px', { exact: true })).toBeVisible();
  await typeNumber(studio, 'Chart height in pixels', '700');
  await expect.element(image.getByText('1280 by 700 px', { exact: true })).toBeVisible();
});
