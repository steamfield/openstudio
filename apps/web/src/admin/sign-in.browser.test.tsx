/** Only an administrator can turn on the provider the operator configured. */
import { expect, test } from 'vitest';
import { accountsServer } from '../test/local-server';
import { renderStudio } from '../test/studio';

const name = 'Allow organization sign-in';
test('an unconfigured organization keeps password sign-in and shows the registration instructions', async () => {
  await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/sign-in' });
  await expect
    .element(studio.getByText('Configure OpenID Connect on the server first.'))
    .toBeVisible();
  await expect.element(studio.getByRole('switch', { name })).toBeDisabled();
  await expect.element(studio.getByText('Password sign-in is always available.')).toBeVisible();
});
test('enable organization sign-in and disable it again after reopening the panel', async () => {
  const issuer = 'https://identity.example.org';
  const server = await accountsServer({
    env: {
      OPENSTUDIO_OIDC_ISSUER: issuer,
      OPENSTUDIO_OIDC_CLIENT_ID: 'desk',
      OPENSTUDIO_OIDC_CLIENT_SECRET: 'private',
    },
  });
  const studio = await renderStudio({ hash: '#/admin/members' });
  const tab = studio.getByRole('tab', { name: 'Sign-in' });
  await tab.click();
  await expect.element(studio.getByText(issuer, { exact: true })).toBeVisible();
  const callback = studio.getByText(/^http:\/\/127\.0\.0\.1:\d+\/sign-in\/oidc\/callback$/);
  await expect.element(callback).toBeVisible();
  const url = callback.element().textContent;
  const control = studio.getByRole('switch', { name });
  await expect.element(control).not.toBeChecked();
  await studio.getByText(name, { exact: true }).click();
  await expect.element(control).toBeChecked();
  await studio.getByRole('tab', { name: 'Members' }).click();
  await tab.click();
  await expect.element(control).toBeChecked();
  await studio.getByText(name, { exact: true }).click();
  await expect.element(control).not.toBeChecked();
  expect(await (await server.request('/admin/sign-in')).json()).toEqual({
    issuer,
    callback: url,
    enabled: false,
    only: false,
  });
});
