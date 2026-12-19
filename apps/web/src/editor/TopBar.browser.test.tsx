import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';

test.each([
  ['Data', '#/data'],
  ['Visualize', '#/visualize/refine'],
  ['Publish', '#/publish'],
])('the brand returns to all charts from %s', async (_step, hash) => {
  const studio = await renderStudio({ hash });
  const brand = studio.getByRole('banner').getByRole('link', { name: /^(OpenStudio|All charts)$/ });
  await brand.click();
  await expect.poll(() => location.hash).toBe('#/');
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
});
