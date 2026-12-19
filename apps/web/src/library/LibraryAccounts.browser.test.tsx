/** Shared-library navigation, ownership and Trash access through a signed-in server. */
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, test } from 'vitest';
import { openStore } from '../store/open-store';
import { SAMPLE_TITLE } from '../test/document-menu';
import { accountsServer } from '../test/local-server';
import { renderStudio } from '../test/studio';

test('Created by me leaves out another member’s charts and a member can only restore from Trash', async () => {
  const server = await accountsServer({ as: 'member' });
  const admin = server.as(server.accounts.admin.email);
  const saved = await admin.request('/charts/rents', {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: chartFixture('rents', { title: 'Household rents' }).body,
  });
  expect(saved.status).toBe(200);
  const studio = await renderStudio({ hash: '#/' });
  const other = studio.getByRole('link', { name: 'Household rents', exact: true });
  await expect.element(other).toBeVisible();
  await studio.getByRole('link', { name: 'Created by me' }).click();
  await expect.element(studio.getByRole('heading', { name: 'Created by me' })).toBeVisible();
  await expect.element(other).not.toBeInTheDocument();
  await expect.element(studio.getByRole('link', { name: SAMPLE_TITLE, exact: true })).toBeVisible();
  await studio.userEvent.keyboard('{Control>}a{/Control}');
  await studio.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.element(studio.getByRole('button', { name: 'Undo' })).toBeVisible();
  await studio.getByRole('link', { name: 'Trash', exact: true }).click();
  const list = studio.getByRole('list', { name: 'Charts' });
  const restore = list.getByRole('button', { name: 'Restore', exact: true });
  await expect.element(restore).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Empty trash' })).not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Delete now' })).not.toBeInTheDocument();
  await restore.click();
  await expect.element(studio.getByText('Nothing deleted in the last 30 days.')).toBeVisible();
  const { store } = await openStore();
  expect(
    (await store.list()).map(({ title, createdBy }) => [title, createdBy?.name]).sort(),
  ).toEqual([
    [SAMPLE_TITLE, 'Bea'],
    ['Household rents', 'Ada'],
  ]);
});

test('Clear examples and Undo affect only the signed-in member’s copies', async () => {
  const server = await accountsServer({ as: 'member' });
  const admin = server.as(server.accounts.admin.email);
  for (const [id, title, client] of [
    ['other', 'Ada copy', admin],
    ['mine', 'Bea copy', server],
  ] as const) {
    const saved = await client.request(`/charts/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
      body: chartFixture(id, { title }).body,
    });
    expect(saved.status).toBe(200);
    const moved = await client.request(`/charts/${id}/project`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'examples' }),
    });
    expect(moved.status).toBe(204);
  }
  const studio = await renderStudio({ hash: '#/examples', empty: true });
  const { store } = await openStore();
  const copies = async () =>
    (await store.list({ includeDeleted: true }))
      .map((c) => [c.id, c.projectId, c.deletedAt !== undefined])
      .sort();
  const before = [
    ['mine', 'examples', false],
    ['other', 'examples', false],
  ];
  expect(await copies()).toEqual(before);
  await studio.getByRole('button', { name: 'Clear examples' }).click();
  await expect.element(studio.getByText('No examples yet')).toBeVisible();
  expect(await copies()).toEqual([
    ['mine', 'examples', true],
    ['other', 'examples', false],
  ]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(studio.getByRole('link', { name: 'Bea copy' })).toBeVisible();
  await expect.element(studio.getByRole('link', { name: 'Ada copy' })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('link', { name: 'Examples', exact: true }))
    .toHaveTextContent('Examples1');
  expect(await copies()).toEqual(before);
});
