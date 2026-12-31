/** Exercises the public-data screen opened from a project: every way back and forward keeps the project. */

import { beforeAll, expect, test } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { findDataKeys } from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { renderStudio } from '../test/studio';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

/**
 * Opens the library, then makes a project in its store. Seeded through the store because the
 * project dialogs are built in another lane; the record is what New project writes.
 */
async function libraryWithProject() {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const project = await store.projects.create({ name: 'Housing costs' });
  return { studio, store, project };
}

test('Use this dataset from a project’s search files the waiting chart in that project', async () => {
  await findDataKeys({ openData: false, model: false });
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  const { studio, store, project } = await libraryWithProject();
  location.hash = `#/new/find?q=rent&project=${project.id}`;
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  await expect
    .element(
      studio.getByRole('heading', {
        name: `Waiting for data from ${FAIR_MARKET_RENTS.name}`,
        exact: true,
      }),
    )
    .toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected the new chart.');
  expect((await store.getMeta(route.id))?.projectId).toBe(project.id);
});

test('a new search from a project’s search keeps the project in the route', async () => {
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  const { studio, project } = await libraryWithProject();
  location.hash = `#/new/find?q=rent&project=${project.id}`;
  await expect
    .element(studio.getByRole('option', { name: FAIR_MARKET_RENTS.name, exact: true }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill('income');
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`#/new/find?q=income&project=${project.id}`);
});

test('the breadcrumb back to New chart keeps the project', async () => {
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  const { studio, project } = await libraryWithProject();
  location.hash = `#/new/find?q=rent&project=${project.id}`;
  await studio
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'New chart', exact: true })
    .click();
  await expect.poll(() => location.hash).toBe(`#/new?project=${project.id}`);
  await expect
    .element(studio.getByText('New charts go in Housing costs.', { exact: true }))
    .toBeVisible();
});

test('Use your own data after a failed search returns to the project’s New chart', async () => {
  stubOpenData({
    '/v1/discover/batch': () => {
      throw new TypeError('Failed to fetch');
    },
  });
  const { studio, project } = await libraryWithProject();
  location.hash = `#/new/find?q=rent&project=${project.id}`;
  const notice = studio.getByRole('status', { name: 'Search status' }).getByRole('alert');
  await notice.getByRole('link', { name: 'Use your own data', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`#/new?project=${project.id}`);
  await expect
    .element(studio.getByText('New charts go in Housing costs.', { exact: true }))
    .toBeVisible();
});
