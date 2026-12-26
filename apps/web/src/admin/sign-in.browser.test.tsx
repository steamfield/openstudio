/** Only an administrator can turn on the provider the operator configured. */
import { expect, onTestFinished, test, vi } from 'vitest';
import { answerWith } from '../library/account-menu/answer-with.test-support';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { renderStudio } from '../test/studio';

const name = 'Allow organization sign-in';
const issuer = 'https://identity.example.org';
const configured = {
  env: {
    OPENSTUDIO_OIDC_ISSUER: issuer,
    OPENSTUDIO_OIDC_CLIENT_ID: 'desk',
    OPENSTUDIO_OIDC_CLIENT_SECRET: 'private',
  },
};
test('an unconfigured organization keeps password sign-in and shows the registration instructions', async () => {
  await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/sign-in' });
  await expect
    .element(studio.getByText('Configure OpenID Connect on the server first.'))
    .toBeVisible();
  await expect.element(studio.getByRole('switch', { name })).toBeDisabled();
  await expect.element(studio.getByText('Password sign-in is always available.')).toBeVisible();
  await expect
    .element(
      studio.getByText(
        'The first time, people at an allowed domain or with an open invite get an account.',
        { exact: false },
      ),
    )
    .toBeVisible();
});
test('enable organization sign-in and disable it again after reopening the panel', async () => {
  const server = await accountsServer(configured);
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

test('under organization-only the switch is on and locked, and passwords read as off', async () => {
  await accountsServer(configured);
  network.use(
    answerWith('/admin/sign-in', (settings) => ({ ...settings, enabled: true, only: true })),
  );
  const studio = await renderStudio({ hash: '#/admin/sign-in' });
  const control = studio.getByRole('switch', { name });
  await expect.element(control).toBeChecked();
  await expect.element(control).toBeDisabled();
  await expect.element(control).toHaveAccessibleDescription("Turned on by the server's settings.");
  await expect
    .element(
      studio.getByText("Password sign-in is turned off by the server's settings.", { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByText('Password sign-in is always available.'))
    .not.toBeInTheDocument();
});

test('a server that does not report only keeps the switch usable', async () => {
  await accountsServer(configured);
  network.use(answerWith('/admin/sign-in', ({ only: _reported, ...settings }) => settings));
  const studio = await renderStudio({ hash: '#/admin/sign-in' });
  const control = studio.getByRole('switch', { name });
  await expect.element(control).not.toBeChecked();
  await expect.element(control).toBeEnabled();
  await expect.element(studio.getByText('Password sign-in is always available.')).toBeVisible();
});

test('settings whose only is not a boolean are unreadable', async () => {
  await accountsServer(configured);
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => logged.mockRestore());
  network.use(answerWith('/admin/sign-in', (settings) => ({ ...settings, only: 'yes' })));
  const studio = await renderStudio({ hash: '#/admin/sign-in' });
  await expect
    .element(
      studio.getByText('OpenStudio could not complete the request. Try again, or reload the page.'),
    )
    .toBeVisible();
  await expect.element(studio.getByRole('switch', { name })).not.toBeInTheDocument();
});
