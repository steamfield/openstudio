import { expect, test } from './support/local';

test('the local deployment serves a tagged editor and the chart library', async ({ page, local }) => {
  await page.goto('/#/');
  const content = await page.locator('meta[name="openstudio-server"]').getAttribute('content');
  expect(JSON.parse(content ?? 'null')).toEqual({
    token: local.token,
    folder: local.folder,
    version: local.version,
  });
  await expect(page.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
});
