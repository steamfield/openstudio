import { expect, test } from 'vitest';
import {
  openRentsPublish,
  publishElsewhere,
  publishFromCard,
  saveChart,
} from '../steps/publish/hosted.test-support';

test('the top bar says Not published until the first publication', async () => {
  const { studio } = await openRentsPublish();
  const banner = studio.getByRole('banner');
  await expect.element(banner.getByText('Not published', { exact: true })).toBeVisible();
  await publishFromCard(studio);
  await expect.element(banner.getByText('Not published', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(banner.getByText('Unpublished changes', { exact: true }))
    .not.toBeInTheDocument();
});

test('an edit to a published chart shows Unpublished changes and Undo clears it', async () => {
  const { studio } = await openRentsPublish();
  await publishFromCard(studio);
  const banner = studio.getByRole('banner');
  const changes = banner.getByText('Unpublished changes', { exact: true });
  await expect.element(banner.getByRole('status')).toHaveTextContent('Saved');
  await expect.element(changes).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Go to Embed' }).click();
  await studio.getByText('Get the data', { exact: true }).click();
  await expect.element(changes).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(changes).not.toBeInTheDocument();
});

test('switching charts shows the badge of the chart now open', async () => {
  const { server, studio } = await openRentsPublish({
    async before(server) {
      await publishElsewhere(server, 'rents', 1, 0);
    },
  });
  await saveChart(server, 'prices', 'House prices');
  const banner = studio.getByRole('banner');
  await expect
    .element(studio.getByRole('button', { name: 'Republish', exact: true }))
    .toBeVisible();
  await expect.element(banner.getByText('Not published', { exact: true })).not.toBeInTheDocument();
  location.hash = '#/chart/prices/publish';
  await expect.element(banner).toMatchTextContent(/House prices/);
  await expect.element(banner.getByText('Not published', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Publish chart', exact: true }))
    .toBeVisible();
});
