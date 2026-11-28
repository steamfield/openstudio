import { expect, test } from 'vitest';
import { rates } from '../../../__tests__/fixtures/phase-3-projects';
import { newProject } from '../../../core/project';
import { renderStudio } from '../../../test/studio';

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
