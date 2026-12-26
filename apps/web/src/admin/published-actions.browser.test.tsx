/** The admin's Published tab: listing live charts, taking one down, and its failures. */
import { expect, test } from 'vitest';
import { commands } from 'vitest/browser';
import {
  isLive,
  publishChart,
  savePublished,
} from '../library/publication/publication.test-support';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { refuseRequests, STUDIO_V1 } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { memberDate } from './member-times';

const STORAGE_REFUSAL = {
  status: 503,
  code: 'publish_failed',
  message:
    'Published files could not be updated. Try again. If it keeps failing, ask an admin to check the server log.',
};

test('an admin takes down a member’s chart after confirming, even with publishing off and its file damaged', async () => {
  const server = await accountsServer();
  const bea = server.as(server.accounts.member.email);
  await savePublished(bea, 'rents', 'Household rents');
  const off = await server.request('/admin/published', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: false }),
  });
  expect(off.status).toBe(200);
  // The library file is overwritten outside the editor; takedown reads only the server's records.
  await commands.localWrite(server.key, 'rents.studio.json', 'not a chart');
  const studio = await renderStudio({ hash: '#/admin/published' });
  const table = studio.getByRole('table', { name: 'Published charts' });
  const row = table.getByRole('row').filter({ hasText: 'Household rents' });
  await expect
    .element(row)
    .toHaveTextContent(`Household rentsBea${memberDate(Date.now(), Date.now())}1Unpublish`);
  await expect
    .element(
      studio.getByText('Publishing is off. Members cannot publish, and you can still unpublish.'),
    )
    .toBeVisible();
  await row.getByRole('button', { name: 'Unpublish Household rents' }).click();
  const dialog = studio.getByRole('dialog', { name: 'Unpublish Household rents?' });
  await expect.element(dialog).toBeVisible();
  expect(await isLive(server, 'rents')).toBe(true);
  await dialog.getByRole('button', { name: 'Unpublish', exact: true }).click();
  await expect.element(studio.getByText('No published charts.')).toBeVisible();
  expect(await isLive(server, 'rents')).toBe(false);
});

test('a refused takedown stays in the dialog and leaves the chart listed', async () => {
  const server = await accountsServer();
  await savePublished(server, 'rents', 'Household rents');
  network.use(
    refuseRequests(
      'DELETE',
      (path) => path === `${STUDIO_V1}/charts/rents/publish`,
      STORAGE_REFUSAL,
    ),
  );
  const studio = await renderStudio({ hash: '#/admin/published' });
  await studio.getByRole('button', { name: 'Unpublish Household rents' }).click();
  const dialog = studio.getByRole('dialog', { name: 'Unpublish Household rents?' });
  await dialog.getByRole('button', { name: 'Unpublish', exact: true }).click();
  await expect.element(dialog.getByText(STORAGE_REFUSAL.message)).toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Unpublish', exact: true }))
    .toBeEnabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Unpublish Household rents' }))
    .toBeVisible();
  expect(await isLive(server, 'rents')).toBe(true);
});

test('a failed read of the list offers Try again', async () => {
  const server = await accountsServer();
  await savePublished(server, 'rents', 'Household rents');
  let refusing = true;
  network.use(
    refuseRequests(
      'GET',
      (path) => path === `${STUDIO_V1}/admin/published`,
      { status: 503, code: 'unavailable', message: 'The server is busy.' },
      () => refusing,
    ),
  );
  const studio = await renderStudio({ hash: '#/admin/published' });
  const retry = studio.getByRole('button', { name: 'Try again' });
  await expect.element(retry).toBeVisible();
  refusing = false;
  await retry.click();
  await expect
    .element(studio.getByRole('button', { name: 'Unpublish Household rents' }))
    .toBeVisible();
});

test('an admin reviews a new edition before taking it down', async () => {
  const server = await accountsServer();
  const bea = server.as(server.accounts.member.email);
  const revision = await savePublished(bea, 'rents', 'Household rents');
  const studio = await renderStudio({ hash: '#/admin/published' });
  const open = studio.getByRole('button', { name: 'Unpublish Household rents' });
  await open.click();
  const confirm = studio
    .getByRole('dialog')
    .getByRole('button', { name: 'Unpublish', exact: true });
  await publishChart(bea, 'rents', revision, 1);
  await confirm.click();
  await expect
    .element(studio.getByText('Version 2 was published elsewhere. Review it before unpublishing.'))
    .toBeVisible();
  await expect.element(studio.getByRole('cell', { name: '2', exact: true })).toBeVisible();
  expect(await isLive(server, 'rents')).toBe(true);
  await open.click();
  await confirm.click();
  await expect.element(studio.getByText('No published charts.')).toBeVisible();
  expect(await isLive(server, 'rents')).toBe(false);
});
