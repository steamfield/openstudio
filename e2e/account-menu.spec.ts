/** Verifies account-menu sign-out across the real POST, navigation and cookie boundary. */
import { expect, test } from './support/accounts';

// Boundary: a real POST clears the session cookie before navigation to the server sign-in page.
test('Ada signs out through the account menu and reaches the server sign-in page', async ({ page, context, accounts }) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Ada', exact: true }).click();
  const posted = page.waitForResponse((response) => new URL(response.url()).pathname === '/sign-out');
  await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click();
  const response = await posted;
  expect(response.request().method()).toBe('POST');
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe('/sign-in');
  await expect(page).toHaveURL(`${accounts.origin}/sign-in`);
  await expect(page.getByRole('heading', { name: 'Sign in to Metro Desk', exact: true })).toBeVisible();
  const me = await page.request.get('/_studio/v1/me', { headers: { 'X-Request-Id': 'menu-signed-out' } });
  expect([me.status(), await me.json()]).toEqual([401, {
    error: { code: 'signed_out', message: 'Signed out. Sign in again to save.', requestId: 'menu-signed-out' },
  }]);
});

// Boundary: stopping the real server makes the sign-out request fail at the network boundary.
test('a sign-out network failure stays in the library and shows a retry notice', async ({ page, context, accounts }) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Ada', exact: true }).click();
  await accounts.stop();
  await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Notification', exact: true }).getByRole('alert')).toHaveText('Could not sign out. Try again.');
  await expect(page).toHaveURL(`${accounts.origin}/#/`);
  await expect(page.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
});
