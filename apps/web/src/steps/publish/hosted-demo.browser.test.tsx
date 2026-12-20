/** The Publish card for a member signed in on the demo, where every page is hidden from search. */
import { expect, test } from 'vitest';
import { demoMember } from '../../test/demo';
import { renderStudio } from '../../test/studio';
import { publishFromCard, saveChart, serverPublication } from './hosted.test-support';

test('on the demo, Hide from search engines is fixed on and publishes a noindex page', async () => {
  const server = await demoMember(true);
  await saveChart(server, 'rents', 'Household rents');
  const studio = await renderStudio({ hash: '#/chart/rents/publish' });
  const hide = studio.getByRole('checkbox', { name: 'Hide from search engines' });
  await expect.element(hide).toBeChecked();
  await expect.element(hide).toBeDisabled();
  await expect
    .element(
      studio.getByText('Charts published on this demo are always hidden from search engines.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await publishFromCard(studio);
  expect(await serverPublication(server)).toMatchObject({ published: true, noindex: true });
});

test('a signed-in demo member sees the Publish card, not the account card', async () => {
  const server = await demoMember(true);
  await saveChart(server, 'rents', 'Household rents');
  const studio = await renderStudio({ hash: '#/chart/rents/publish' });
  await expect
    .element(studio.getByRole('button', { name: 'Publish chart', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'Request access', exact: true }))
    .not.toBeInTheDocument();
});
