/** The library's demo entry points: Sign in for signed-out demo visitors, In this browser for members. */
import { expect, test } from 'vitest';
import { demoPage } from '../test/demo';
import { accountsServer } from '../test/local-server';
import { renderStudio } from '../test/studio';
import { BROWSER_TITLE, browserChart, signedInDemo } from './demo-transfer.test-support';

test('a signed-out demo visitor gets a Sign in link in the library top bar', async () => {
  const studio = await renderStudio({ hash: '#/', project: browserChart(), beforeMount: demoPage });
  await expect
    .element(studio.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true }))
    .toHaveAttribute('href', '/sign-in');
  await expect
    .element(studio.getByRole('region', { name: 'In this browser' }))
    .not.toBeInTheDocument();
});

test('a browser library outside the demo offers no Sign in link', async () => {
  const studio = await renderStudio({ hash: '#/', project: browserChart() });
  const banner = studio.getByRole('banner');
  await expect.element(banner.getByRole('link', { name: 'New chart' })).toBeVisible();
  await expect.element(banner.getByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
});

test('a signed-in member outside the demo sees no In this browser area', async () => {
  const studio = await renderStudio({
    hash: '#/',
    project: browserChart(),
    beforeMount: async () => {
      await accountsServer({ as: 'member' });
    },
  });
  await expect.element(studio.getByRole('button', { name: 'Bea', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('region', { name: 'In this browser' }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Move to my account' }))
    .not.toBeInTheDocument();
});

test('a signed-in demo member sees each browser chart with Move to my account and no Sign in', async () => {
  const { studio } = await signedInDemo();
  const area = studio.getByRole('region', { name: 'In this browser' });
  await expect
    .element(area)
    .toHaveTextContent(
      `In this browserCharts you made before signing in are still saved in this browser. Move to my account copies a chart into your account with its theme and uploaded fonts. The chart in this browser stays where it is.${BROWSER_TITLE}Move to my account`,
    );
  await expect
    .element(studio.getByRole('banner').getByRole('link', { name: 'Sign in' }))
    .not.toBeInTheDocument();
});
