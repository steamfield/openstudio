import { expect, test } from 'vitest';
import { rates } from '../../../__tests__/fixtures/phase-3-projects';
import { newProject } from '../../../core/project';
import { renderStudio } from '../../../test/studio';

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
