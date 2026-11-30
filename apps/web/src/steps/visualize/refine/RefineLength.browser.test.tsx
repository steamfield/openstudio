/** Refine stays within two screens when every section is open. */

import { CHART_TYPE_METADATA } from '@openstudio/core/chart-types/metadata';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';

const types = CHART_TYPE_METADATA.flatMap(({ id }) => (id === 'table' ? [] : [id]));
test.each([...types, undefined])('all Refine controls fit two screens for %s', async (type) => {
  const studio = await renderStudio({
    project: type ? refineProject(type) : undefined,
    viewport: { width: 1280, height: 900 },
  });
  const panel = studio.getByRole('tabpanel');
  for (const button of panel.getByRole('heading').getByRole('button').all())
    if ((await button.findElement()).getAttribute('aria-expanded') === 'false')
      await button.click();
  expect((await panel.findElement()).scrollHeight).toBeLessThanOrEqual(1800);
});
