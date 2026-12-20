/** The System page's publishing switch shows only what the server confirmed. */
import { expect, test } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { network } from '../../test/network/browser';
import { holdStudioRequest, refuseRequests, STUDIO_V1 } from '../../test/network/studio-server';
import { renderStudio } from '../../test/studio';

async function enabled(server: Awaited<ReturnType<typeof accountsServer>>) {
  return ((await (await server.request('/admin/published')).json()) as { enabled: boolean })
    .enabled;
}

test('the switch reads the saved setting from the server', async () => {
  const server = await accountsServer();
  const off = await server.request('/admin/published', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: false }),
  });
  expect(off.status).toBe(200);
  const studio = await renderStudio({ hash: '#/admin/system' });
  const section = studio.getByRole('region', { name: 'Publishing' });
  const toggle = section.getByRole('switch', { name: 'Allow publishing' });
  const label = section.getByText('Allow publishing', { exact: true });
  await expect.element(toggle).not.toBeChecked();
  await label.click();
  await expect.element(toggle).toBeChecked();
  expect(await enabled(server)).toBe(true);
});

test('the switch waits for the server before it moves', async () => {
  const server = await accountsServer();
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = false;
  network.use(
    holdStudioRequest('/admin/published', released, {
      method: 'PUT',
      onHeld: () => {
        held = true;
      },
    }),
  );
  const studio = await renderStudio({ hash: '#/admin/system' });
  const section = studio.getByRole('region', { name: 'Publishing' });
  const toggle = section.getByRole('switch', { name: 'Allow publishing' });
  const label = section.getByText('Allow publishing', { exact: true });
  await label.click();
  await expect.poll(() => held).toBe(true);
  await expect.element(toggle).toBeChecked();
  await expect.element(toggle).toBeDisabled();
  release();
  await expect.element(toggle).not.toBeChecked();
  await expect.element(toggle).toBeEnabled();
  expect(await enabled(server)).toBe(false);
});

test('a refused change leaves the switch on and says why', async () => {
  const server = await accountsServer();
  network.use(
    refuseRequests('PUT', (path) => path === `${STUDIO_V1}/admin/published`, {
      status: 403,
      code: 'forbidden',
      message: 'Only admins can change this.',
    }),
  );
  const studio = await renderStudio({ hash: '#/admin/system' });
  const section = studio.getByRole('region', { name: 'Publishing' });
  const toggle = section.getByRole('switch', { name: 'Allow publishing' });
  const label = section.getByText('Allow publishing', { exact: true });
  await label.click();
  await expect.element(section.getByRole('alert')).toBeVisible();
  await expect.element(toggle).toBeChecked();
  await expect.element(toggle).toBeEnabled();
  expect(await enabled(server)).toBe(true);
});
