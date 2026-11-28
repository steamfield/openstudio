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
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
});

test('the brand link is named All charts on a phone', async () => {
  const studio = await renderStudio({ viewport: { width: 390, height: 844 } });
  await studio.getByRole('banner').getByRole('link', { name: 'All charts', exact: true }).click();
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
});
