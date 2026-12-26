/** Deleting from the accounts library asks for every live chart to be unpublished first. */
import { expect, test } from 'vitest';
import { openStore } from '../../store/open-store';
import { SAMPLE_TITLE } from '../../test/document-menu';
import { accountsServer } from '../../test/local-server';
import { network } from '../../test/network/browser';
import {
  forwardToServer,
  localRoute,
  refuseRequests,
  STUDIO_V1,
} from '../../test/network/studio-server';
import { renderStudio } from '../../test/studio';
import { isLive, publishChart, savePublished } from './publication.test-support';

async function trashed() {
  const { store } = await openStore();
  return (await store.list({ includeDeleted: true }))
    .map(({ title, deletedAt }) => [title, deletedAt !== undefined])
    .sort();
}

const NOTHING_TRASHED = [
  [SAMPLE_TITLE, false],
  ['Household rents', false],
];

test('the publisher unpublishes a chart in the delete dialog, then deletes it', async () => {
  const server = await accountsServer({ as: 'member' });
  await savePublished(server, 'rents', 'Household rents');
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Actions for Household rents' }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart' }).click();
  const dialog = studio.getByRole('dialog', { name: 'Unpublish before deleting' });
  await expect
    .element(dialog.getByText('This chart is published. Unpublish it before you delete it.'))
    .toBeVisible();
  const remove = dialog.getByRole('button', { name: 'Delete chart' });
  await expect.element(remove).toBeDisabled();
  expect(await trashed()).toEqual(NOTHING_TRASHED);
  await dialog.getByRole('button', { name: 'Unpublish Household rents' }).click();
  await expect.element(dialog.getByText('Unpublished', { exact: true })).toBeVisible();
  expect(await isLive(server, 'rents')).toBe(false);
  await remove.click();
  await expect.element(studio.getByRole('button', { name: 'Undo' })).toBeVisible();
  expect(await trashed()).toEqual([
    [SAMPLE_TITLE, false],
    ['Household rents', true],
  ]);
});

test('a selection with another member’s live chart deletes nothing and says who can unpublish', async () => {
  const server = await accountsServer({ as: 'member' });
  const admin = server.as(server.accounts.admin.email);
  await savePublished(admin, 'rents', 'Household rents');
  const studio = await renderStudio({ hash: '#/' });
  await expect.element(studio.getByRole('link', { name: 'Household rents' })).toBeVisible();
  await studio.userEvent.keyboard('{Control>}a{/Control}');
  await studio.getByRole('button', { name: 'Delete', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Unpublish before deleting' });
  await expect
    .element(
      dialog.getByText(
        '1 of the 2 charts you chose is published. Unpublish them before you delete any of them.',
      ),
    )
    .toBeVisible();
  await expect.element(dialog.getByText('Ada or an admin can unpublish it.')).toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Unpublish Household rents' }))
    .not.toBeInTheDocument();
  await expect.element(dialog.getByRole('button', { name: 'Delete 2 charts' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(studio.getByRole('link', { name: SAMPLE_TITLE })).toBeVisible();
  expect(await trashed()).toEqual(NOTHING_TRASHED);
});

test('Clear examples is held while an example is live', async () => {
  const server = await accountsServer({ as: 'member' });
  await savePublished(server, 'rents', 'Household rents');
  const moved = await server.request('/charts/rents/project', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: 'examples' }),
  });
  expect(moved.status).toBe(204);
  const studio = await renderStudio({ hash: '#/examples' });
  await studio.getByRole('button', { name: 'Clear examples' }).click();
  const dialog = studio.getByRole('dialog', { name: 'Unpublish before deleting' });
  await expect
    .element(dialog.getByRole('button', { name: 'Unpublish Household rents' }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(studio.getByRole('link', { name: 'Household rents' })).toBeVisible();
  expect(await trashed()).toEqual(NOTHING_TRASHED);
});

test('a refused unpublish stays in the dialog and the chart stays live and undeleted', async () => {
  const server = await accountsServer({ as: 'member' });
  await savePublished(server, 'rents', 'Household rents');
  network.use(
    refuseRequests('DELETE', (path) => path === `${STUDIO_V1}/charts/rents/publish`, {
      status: 503,
      code: 'publish_failed',
      message:
        'Published files could not be updated. Try again. If it keeps failing, ask an admin to check the server log.',
    }),
  );
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Actions for Household rents' }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart' }).click();
  const dialog = studio.getByRole('dialog', { name: 'Unpublish before deleting' });
  await dialog.getByRole('button', { name: 'Unpublish Household rents' }).click();
  await expect
    .element(
      dialog.getByText(
        'Published files could not be updated. Try again. If it keeps failing, ask an admin to check the server log.',
      ),
    )
    .toBeVisible();
  await expect.element(dialog.getByRole('button', { name: 'Delete chart' })).toBeDisabled();
  await expect
    .element(dialog.getByRole('button', { name: 'Unpublish Household rents' }))
    .toBeEnabled();
  expect(await isLive(server, 'rents')).toBe(true);
  expect(await trashed()).toEqual(NOTHING_TRASHED);
});

test('the server refuses to delete a live chart', async () => {
  const server = await accountsServer({ as: 'member' });
  await savePublished(server, 'rents', 'Household rents');
  const refused = await server.request(`/charts/rents?at=${Date.now()}`, { method: 'DELETE' });
  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({
    error: { code: 'publish_live', message: 'Unpublish this chart before deleting it.' },
  });
});

test('deleting a project into Trash is held while one of its charts is live', async () => {
  const server = await accountsServer({ as: 'member' });
  await savePublished(server, 'rents', 'Household rents');
  const created = await server.request('/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Housing' }),
  });
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };
  const filed = await server.request('/charts/rents/project', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: id }),
  });
  expect(filed.status).toBe(204);
  const studio = await renderStudio({ hash: `#/project/${id}` });
  await studio.getByRole('button', { name: 'More for Housing', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete project', exact: true }).click();
  const project = studio.getByRole('dialog', { name: 'Delete Housing?' });
  await project.getByRole('radiogroup').getByText('Move it to Trash', { exact: true }).click();
  await project.getByRole('button', { name: 'Delete project' }).click();
  const dialog = studio.getByRole('dialog', { name: 'Unpublish before deleting' });
  await expect
    .element(dialog.getByRole('button', { name: 'Unpublish Household rents' }))
    .toBeVisible();
  await expect.element(project).not.toBeInTheDocument();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(studio.getByRole('heading', { name: 'Housing' })).toBeVisible();
  expect(await trashed()).toEqual(NOTHING_TRASHED);
  const { store } = await openStore();
  expect((await store.projects.list()).map(({ name }) => name)).toEqual(['Housing']);
});

test.each(['republished', 'unpublished', 'restored'])(
  'a chart %s during deletion is checked again',
  async (change) => {
    const server = await accountsServer();
    const revision = await savePublished(server, 'rents', 'Household rents');
    const studio = await renderStudio({ hash: '#/' });
    await studio.getByRole('button', { name: 'Actions for Household rents' }).click();
    await studio.getByRole('menuitem', { name: 'Delete chart' }).click();
    const dialog = studio.getByRole('dialog', { name: 'Unpublish before deleting' });
    const takeDown = dialog.getByRole('button', { name: 'Unpublish Household rents' });
    await expect.element(takeDown).toBeVisible();
    const remove = dialog.getByRole('button', { name: 'Delete chart' });
    if (change !== 'republished') {
      const result = await server.request('/charts/rents/publish?expectedVersion=1', {
        method: 'DELETE',
      });
      expect(result.status).toBe(200);
    }
    if (change === 'restored') {
      network.use(
        localRoute(
          'DELETE',
          (path) => path === `${STUDIO_V1}/charts/rents/publish`,
          async ({ request }) => {
            const reply = await forwardToServer(request);
            if (reply.status === 404) await publishChart(server, 'rents', revision, 1);
            return reply;
          },
        ),
      );
    }
    if (change !== 'unpublished') {
      if (change === 'republished') await publishChart(server, 'rents', revision, 1);
      await takeDown.click();
      await expect
        .element(
          dialog.getByText('Version 2 was published elsewhere. Review it before unpublishing.'),
        )
        .toBeVisible();
      await expect.element(remove).toBeDisabled();
      expect(await isLive(server, 'rents')).toBe(true);
    }
    await takeDown.click();
    await expect.element(remove).toBeEnabled();
    expect(await isLive(server, 'rents')).toBe(false);
    await remove.click();
    await expect.element(studio.getByRole('button', { name: 'Undo' })).toBeVisible();
    expect(await trashed()).toEqual([
      [SAMPLE_TITLE, false],
      ['Household rents', true],
    ]);
  },
);
