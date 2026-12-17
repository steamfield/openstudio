/** Switching from a deep Refine control to Layout in the docked inspector. */
import { expect, test } from 'vitest';
import { bar } from '../../test/branches';
import { branchesProject } from '../../test/fixtures/branches-projects';
import { expectUndo } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';

test('Layout stays within reach while highlighting Central deep in Refine', async () => {
  const studio = await renderStudio({
    project: branchesProject(),
    hash: '#/visualize/refine',
    viewport: { width: 1280, height: 800 },
  });
  const layout = studio.getByRole('tab', { name: 'Layout', exact: true });
  const top = () => layout.element().getBoundingClientRect().top;
  await expect.element(layout).toBeVisible();
  const initial = top();
  await bar(studio, 'Central: 8.7k').click();
  const highlight = studio.getByRole('button', { name: 'Highlight Central', exact: true });
  (await highlight.findElement()).scrollIntoView({ block: 'center' });
  await highlight.click();
  await expectUndo(studio, 'Highlight Central');
  // A click on an offscreen tab would scroll it back into view and hide the regression.
  expect(top()).toBe(initial);
  await layout.click();
  await studio.getByRole('row', { name: 'Broadsheet', exact: true }).click();
  await expectUndo(studio, 'Apply theme “Broadsheet”');
});
