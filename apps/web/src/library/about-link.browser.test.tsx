/** The library's "About OpenStudio" link appears only when the build names a marketing site. */

import { afterEach, expect, test, vi } from 'vitest';
import { renderStudio } from '../test/studio';

const about = { name: 'About OpenStudio', exact: true };

afterEach(() => vi.unstubAllEnvs());

test('The library links to the marketing site when the build sets its URL', async () => {
  vi.stubEnv('VITE_STUDIO_SITE_URL', '/');
  const studio = await renderStudio({ hash: '#/' });

  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  const link = studio.getByRole('link', about);
  await expect.element(link).toHaveAttribute('href', '/');
  await expect.element(link).not.toHaveAttribute('target');
});

test('The library has no About link when the build leaves the site URL unset', async () => {
  vi.stubEnv('VITE_STUDIO_SITE_URL', '');
  const studio = await renderStudio({ hash: '#/' });

  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('link', { name: 'New chart', exact: true })).toBeVisible();
  await expect.element(studio.getByRole('link', about)).not.toBeInTheDocument();
});
