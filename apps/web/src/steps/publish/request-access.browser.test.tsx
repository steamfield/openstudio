/** The demo can send a visitor back to their own private request, but never to an arbitrary URL. */
import { expect, test } from 'vitest';
import { demoPage } from '../../test/demo';
import { renderStudio } from '../../test/studio';

test('a signed-out visitor can request an account without publishing any data', async () => {
  demoPage();
  localStorage.setItem('openstudio:access-request', '//other.example.org/');
  const studio = await renderStudio({ hash: '#/publish' });
  await expect
    .element(studio.getByRole('link', { name: 'Request access', exact: true }))
    .toHaveAttribute('href', '/request-access');
  await expect
    .element(studio.getByRole('link', { name: 'Run OpenStudio', exact: true }))
    .toHaveAttribute('href', '/docs/self-hosting/docker/');
});
