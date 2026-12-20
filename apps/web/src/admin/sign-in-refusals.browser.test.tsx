/** Refused and unreadable sign-in settings answers never turn the switch on. */
import { HttpResponse, http } from 'msw';
import { expect, test } from 'vitest';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { STUDIO_V1 } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';

const name = 'Allow organization sign-in';
const env = {
  OPENSTUDIO_OIDC_ISSUER: 'https://identity.example.org',
  OPENSTUDIO_OIDC_CLIENT_ID: 'desk',
  OPENSTUDIO_OIDC_CLIENT_SECRET: 'private',
};

test('a malformed settings answer shows no switch until Try again reads a real one', async () => {
  await accountsServer({ env });
  network.use(
    http.get(`${STUDIO_V1}/admin/sign-in`, () => HttpResponse.json({ enabled: true }), {
      once: true,
    }),
  );
  const studio = await renderStudio({ hash: '#/admin/sign-in' });
  const panel = studio.getByRole('tabpanel', { name: 'Sign-in', exact: true });
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent(
      'OpenStudio could not complete the request. Try again, or reload the page.Try again',
    );
  await expect.element(panel.getByRole('switch', { name })).not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect.element(panel.getByRole('switch', { name })).not.toBeChecked();
  await expect.element(panel.getByRole('switch', { name })).toBeEnabled();
});

test('a signed-out change keeps the switch on the last confirmed value', async () => {
  const server = await accountsServer({ env });
  const studio = await renderStudio({ hash: '#/admin/sign-in' });
  const panel = studio.getByRole('tabpanel', { name: 'Sign-in', exact: true });
  const control = panel.getByRole('switch', { name });
  await expect.element(control).not.toBeChecked();
  await server.signOut(server.accounts.admin.email);
  await panel.getByText(name, { exact: true }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('Signed out. Sign in again to save.');
  await expect.element(control).not.toBeChecked();
  await expect.element(control).toBeEnabled();
});
