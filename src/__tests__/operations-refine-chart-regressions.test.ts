/** Regressions for chart Refine operations called through the registry. */

import { expect, it } from 'vitest';
import { newProject } from '../core/project';
import { run } from '../test/fixtures/operation-assertions';
import { rates } from '../test/fixtures/phase-3-projects';

it('refuses category sorting on a quantitative vertical axis', () => {
  const project = newProject(rates);

  expect(run(project, 'sorting.setCategoryOrder', { axis: 'y', choice: 'descending' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Category sorting requires a category field on the vertical axis.',
  });
});
