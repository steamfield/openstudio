import { newProject } from '@openstudio/core/project';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import { renderStudio } from '../../test/studio';

test('applying the axis label improvement leaves the engine’s named undo step', async () => {
  const project = newProject({ ...rates, theme: { fonts: { sizes: { axisTick: 8 } } } });
  const studio = await renderStudio({ hash: '#/publish', project });
  const checks = studio.getByRole('region', { name: 'Checks', exact: true });
  const smallLabels = checks.getByRole('listitem').filter({
    hasText: 'Axis labels are smaller than the 12px editorial target.',
  });
  await smallLabels.getByRole('button', { name: 'Preview fix', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Review the improvement', exact: true });
  const apply = dialog.getByRole('button', { name: 'Apply improvement', exact: true });
  await expect.element(apply).toBeEnabled();
  (await apply.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(smallLabels).not.toBeInTheDocument();

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Use 12px axis labels');
  await undo.click();
  await expect.element(smallLabels).toBeVisible();
});
