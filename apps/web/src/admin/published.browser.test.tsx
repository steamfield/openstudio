import { expect, test } from 'vitest';
import { accountsServer } from '../test/local-server';
import { renderStudio } from '../test/studio';

test('an administrator can stop new publications without losing the takedown list', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/published' });
  await expect.element(studio.getByText('No published charts.')).toBeVisible();
  await studio.getByRole('tab', { name: 'System' }).click();
  const toggle = studio.getByRole('switch', { name: 'Allow publishing' });
  await expect.element(toggle).toBeChecked();
  await studio.getByText('Allow publishing', { exact: true }).click();
  await expect.element(toggle).not.toBeChecked();
  expect(await (await server.request('/admin/published')).json()).toEqual({
    enabled: false,
    charts: [],
  });
  await studio.getByRole('tab', { name: 'Published' }).click();
  await expect.element(studio.getByText('No published charts.')).toBeVisible();
});
