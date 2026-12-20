/** The editor top bar's Sign in link, offered only to a signed-out demo visitor. */
import { expect, test } from 'vitest';
import { demoMember, demoPage } from '../test/demo';
import { renderStudio } from '../test/studio';

test('a signed-out demo visitor can sign in and come back to the same chart and step', async () => {
  demoPage();
  const studio = await renderStudio({ hash: '#/publish' });
  const banner = studio.getByRole('banner');
  await expect.element(banner.getByRole('link', { name: 'Publish', exact: true })).toBeVisible();
  const chart = location.hash.match(/^#\/chart\/([^/]+)\/publish$/)?.[1];
  expect(chart).toBeTruthy();
  await expect
    .element(banner.getByRole('link', { name: 'Sign in', exact: true }))
    .toHaveAttribute('href', `/sign-in#/chart/${chart}/publish`);
});

test('a browser-only install without the demo has no Sign in link', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const banner = studio.getByRole('banner');
  await expect.element(banner.getByRole('link', { name: 'Publish', exact: true })).toBeVisible();
  await expect
    .element(banner.getByRole('link', { name: 'Sign in', exact: true }))
    .not.toBeInTheDocument();
});

test('a member signed in on the demo has no Sign in link', async () => {
  await demoMember(true);
  const studio = await renderStudio({ hash: '#/publish' });
  const banner = studio.getByRole('banner');
  await expect.element(banner.getByRole('link', { name: 'Publish', exact: true })).toBeVisible();
  await expect
    .element(banner.getByRole('link', { name: 'Sign in', exact: true }))
    .not.toBeInTheDocument();
});
