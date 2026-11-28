import { expect, test } from 'vitest';
import { failChartWrites, restoreChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { renameDocument } from './document-menu.browser';

test('a full store offers Download project first and retries the same edit', async () => {
  const studio = await renderStudio();
  const proceed = studio.getByRole('button', { name: 'Proceed', exact: true });
  await expect.element(proceed).toBeVisible();
  const primaryFill = getComputedStyle(await proceed.findElement()).backgroundColor;
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);
  failChartWrites();
  await renameDocument(studio, 'Retry this chart');

  await expect.element(status).toMatchTextContent(/^Not saved$/);
  const alert = studio.getByRole('region', { name: 'Notification' });
  await expect
    .element(alert.getByText('This browser is out of space', { exact: true }))
    .toBeVisible();
  const download = alert.getByRole('button', { name: 'Download project', exact: true });
  await expect.element(download).toBeVisible();
  await expect
    .poll(async () => getComputedStyle(await download.findElement()).backgroundColor)
    .toBe(primaryFill);
  await expect
    .poll(async () => getComputedStyle(await proceed.findElement()).backgroundColor)
    .not.toBe(primaryFill);

  restoreChartWrites();
  await alert.getByRole('button', { name: 'Try saving again', exact: true }).click();
  await expect.element(status).toMatchTextContent(/^Saved$/);
  await expect
    .element(studio.getByRole('button', { name: 'Retry this chart, document menu' }))
    .toBeVisible();
});
