/** Switching from a deep Refine control to Layout in the docked inspector. */
import { expect, test } from 'vitest';
import { bar } from '../../test/branches';
import { annotatedProject } from '../../test/fixtures/annotate-projects';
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

test('the Social scope stays in view while reaching Edit globally below many notes', async () => {
  const project = annotatedProject(
    Array.from({ length: 14 }, (_, index) => ({
      id: `year-${index}`,
      type: 'text' as const,
      text: `Report for ${2010 + index}`,
      x: `${2010 + index}-01-01`,
      y: 100 + index * 25,
    })),
  );
  const studio = await renderStudio({ project, hash: '#/visualize/annotate' });
  await studio
    .getByRole('radiogroup', { name: 'Preview mode' })
    .getByText('Social', { exact: true })
    .click();
  const scope = studio.getByRole('radiogroup', { name: 'Edit scope' });
  await expect.element(scope).toBeVisible();
  const initial = scope.element().getBoundingClientRect().top;
  const global = studio.getByRole('button', { name: 'Edit globally', exact: true });
  global.element().focus();
  await expect.element(global).toHaveFocus();
  expect(scope.element().getBoundingClientRect().top).toBe(initial);
  expect(global.element().getBoundingClientRect().bottom).toBeLessThan(
    studio.getByRole('button', { name: 'Proceed', exact: true }).element().getBoundingClientRect()
      .top,
  );
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(scope.getByRole('radio', { name: 'Global' })).toBeChecked();
});
