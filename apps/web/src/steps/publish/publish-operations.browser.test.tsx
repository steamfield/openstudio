import { newProject } from '@openstudio/core/project';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { CLARITY_SNAPSHOT } from '@openstudio/core/theme/built-in';
import { expect, test } from 'vitest';
import { chartBackground } from '../../test/chart-background';
import { RENDERED_DOWNLOAD } from '../../test/document-menu';
import { renderStudio } from '../../test/studio';
import { goToStep } from '../../test/visualize-step';

test('applying the axis label improvement leaves the engine’s named undo step', async () => {
  const project = newProject({ ...rates, theme: { fonts: { sizes: { axisTick: 8 } } } });
  const studio = await renderStudio({ hash: '#/publish', project });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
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

test('Dark mode draws both Before and After fix previews with dark backgrounds', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: newProject({
      ...rates,
      theme: { ...CLARITY_SNAPSHOT, fonts: { sizes: { axisTick: 8 } } },
    }),
  });
  await studio
    .getByRole('radiogroup', { name: 'Dark mode' })
    .getByText('Dark', { exact: true })
    .click();
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const check = studio
    .getByRole('region', { name: 'Checks', exact: true })
    .getByRole('listitem')
    .filter({ hasText: 'Axis labels are smaller than the 12px editorial target.' });
  await check.getByRole('button', { name: 'Preview fix', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Review the improvement', exact: true });
  for (const heading of ['Before', 'After']) {
    const section = (
      await dialog.getByRole('heading', { name: heading, exact: true }).findElement()
    ).parentElement;
    if (!section) throw new Error('Fix preview has no section.');
    await expect.poll(() => chartBackground(section), RENDERED_DOWNLOAD).toBe('#09090b');
  }
});
