import { expect, test } from 'vitest';
import { ratesTable } from '../../../__tests__/fixtures/phase-3-projects';
import { newProject } from '../../../core/project';
import { renderStudio } from '../../../test/studio';
import { preview, sectionHead } from '../visualize.browser';

test('moving Rate before Year leaves a named undo step', async () => {
  const studio = await renderStudio({ project: newProject(ratesTable) });
  const headings = preview(studio).getByRole('columnheader');
  await expect.element(headings.nth(0)).toHaveAccessibleName(/^Year\b/);
  await sectionHead(studio, 'Rate Column').click();
  await studio.getByRole('button', { name: 'Move column earlier', exact: true }).click();
  await expect.element(headings.nth(0)).toHaveAccessibleName(/^Rate\b/);

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Move the Rate column earlier');
  await undo.click();
  await expect.element(headings.nth(0)).toHaveAccessibleName(/^Year\b/);
});
