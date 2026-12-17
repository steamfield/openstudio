/** A public-data draft's search, kept in the tab that started it and offered again on reopening. */

import { pendingTableProject } from '@openstudio/core/new-chart';
import { afterEach, expect, it, vi } from 'vitest';
import { chartHash, parseAppRoute } from '../app/routes';
import { paste } from '../test/clipboard';
import { goToStep } from '../test/data-step';
import {
  buildFindDataChart,
  DATASET,
  FIND_REQUEST,
  findDataKeys,
  QUESTION,
} from '../test/find-data';
import { stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import {
  forgetPendingRequest,
  keepPendingRequest,
  pendingScope,
  readPendingRequest,
} from './pending-request';

type Studio = Awaited<ReturnType<typeof buildFindDataChart>>;

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

/** Starts a draft from a search result, the way an author does, and returns its id. */
async function startDraft(charts?: Parameters<typeof buildFindDataChart>[0]) {
  await findDataKeys();
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  const model = stubFindDataModel([]);
  const studio = await buildFindDataChart(charts);
  const route = parseAppRoute(location.hash);
  if (route?.name !== 'chart') throw new Error(`Expected a chart route, got ${location.hash}`);
  await expect
    .element(studio.getByRole('heading', { name: `Waiting for data from ${DATASET.name}` }))
    .toBeVisible();
  return { studio, id: route.id, model };
}

/** Leaves the chart for the library and opens `id` again in the same tab. */
async function reopen(studio: Studio, id: string, name = DATASET.name) {
  const menu = studio.getByRole('button', { name: `${name}, document menu`, exact: true });
  location.hash = '#/';
  await expect.element(menu).not.toBeInTheDocument();
  location.hash = chartHash(id, { name: 'data' });
  await expect.element(menu).toBeVisible();
}

const saved = (studio: Studio) => studio.getByRole('region', { name: 'Saved data search' });
const unavailable = (studio: Studio) =>
  studio.getByRole('region', { name: 'Data search unavailable' });

it('reopening a draft in its tab offers the kept search, and Resume waits for Send', async () => {
  const { studio, id, model } = await startDraft();
  await reopen(studio, id);
  const offer = saved(studio);
  await expect
    .element(offer.getByRole('heading', { name: `Waiting for data from ${DATASET.name}` }))
    .toBeVisible();
  await expect.element(offer.getByRole('button', { name: 'Discard search' })).toBeVisible();
  await offer.getByRole('button', { name: 'Resume search', exact: true }).click();
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  await expect.element(offer).not.toBeInTheDocument();
  expect(model.bodies).toEqual([]);
});

it('discarding the kept search does not offer it on the next reopen', async () => {
  const { studio, id } = await startDraft();
  await reopen(studio, id);
  await saved(studio).getByRole('button', { name: 'Discard search', exact: true }).click();
  await expect.element(saved(studio)).not.toBeInTheDocument();
  await reopen(studio, id);
  await expect
    .element(studio.getByRole('button', { name: 'Import data', exact: true }))
    .toBeVisible();
  await expect.element(saved(studio)).not.toBeInTheDocument();
  await expect
    .element(unavailable(studio).getByRole('link', { name: 'Search public data' }))
    .toBeVisible();
});

it('another empty draft in the same tab does not show the first draft’s search', async () => {
  const other = pendingTableProject('Other draft');
  const { studio, id } = await startDraft({ charts: [other] });
  await reopen(studio, id);
  await expect.element(saved(studio)).toBeVisible();
  location.hash = '#/';
  await studio.getByRole('link', { name: 'Other draft' }).first().click();
  await expect
    .element(studio.getByRole('button', { name: 'Other draft, document menu', exact: true }))
    .toBeVisible();
  await goToStep(studio, 'Data');
  await expect
    .element(studio.getByRole('button', { name: 'Import data', exact: true }))
    .toBeVisible();
  await expect.element(saved(studio)).not.toBeInTheDocument();
  await reopen(studio, id);
  await expect.element(saved(studio)).toBeVisible();
});

it('a tab that refuses storage reopens the draft with a fresh search', async () => {
  const { studio, id } = await startDraft();
  vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
    throw new DOMException('The tab refused storage.', 'SecurityError');
  });
  await reopen(studio, id);
  const notice = unavailable(studio);
  await expect
    .element(notice.getByRole('link', { name: 'Search public data', exact: true }))
    .toHaveAttribute('href', '#/new/find');
  await expect.element(saved(studio)).not.toBeInTheDocument();
});

it('a kept search that no longer reads as a request reopens with a fresh search', async () => {
  const { studio, id } = await startDraft();
  const keptKey = () =>
    Object.keys(sessionStorage).find((key) => sessionStorage.getItem(key)?.includes(DATASET.ref));
  await expect.poll(keptKey).toBeDefined();
  const kept = keptKey() ?? '';
  const entry = JSON.parse(sessionStorage.getItem(kept) ?? '');
  sessionStorage.setItem(
    kept,
    JSON.stringify({ ...entry, request: { ...entry.request, dataset: 'not a dataset' } }),
  );
  await reopen(studio, id);
  await expect
    .element(unavailable(studio).getByRole('link', { name: 'Search public data', exact: true }))
    .toBeVisible();
  await expect.element(saved(studio)).not.toBeInTheDocument();
  expect(Object.keys(sessionStorage)).not.toContain(kept);
});

it('pasting a table into the draft removes the search kept in the tab', async () => {
  const { studio, id } = await startDraft();
  const scope = await pendingScope(id, { kind: 'browser' }, null);
  if (!scope) throw new Error('A browser library always has a scope.');
  // Once the chart has rows nothing in the editor reads the kept copy, so read it directly.
  await expect
    .poll(() => readPendingRequest(scope))
    .toEqual({ kind: 'found', request: FIND_REQUEST });
  await paste(document.body, 'State,Rent\nIowa,900\nOhio,1000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect.element(studio.getByRole('grid').getByText('Iowa', { exact: true })).toBeVisible();
  expect(parseAppRoute(location.hash)).toEqual({ name: 'chart', id, route: { name: 'data' } });
  await expect.poll(() => readPendingRequest(scope)).toEqual({ kind: 'none' });
});

it('a search kept by one account is removed, unshown, when another account reads the tab', async () => {
  const server = { kind: 'server', host: 'studio.example' } as const;
  const first = await pendingScope('chart-1', server, 'session-a');
  const second = await pendingScope('chart-1', server, 'session-b');
  if (!first || !second) throw new Error('Web Crypto is missing from the browser test.');
  expect(keepPendingRequest(first, FIND_REQUEST)).toBe(true);
  expect(readPendingRequest(first)).toEqual({ kind: 'found', request: FIND_REQUEST });
  expect(readPendingRequest(second)).toEqual({ kind: 'none' });
  expect(readPendingRequest(first)).toEqual({ kind: 'none' });
  expect(JSON.stringify({ ...sessionStorage })).not.toContain('session-a');
  forgetPendingRequest('chart-1');
});

it.each([
  'editor',
  'library',
])('deleting a draft from the %s forgets its search even after Undo', async (surface) => {
  const { studio, id } = await startDraft();
  await reopen(studio, id);
  await expect.element(saved(studio)).toBeVisible();
  if (surface === 'library') {
    location.hash = '#/';
    await studio.getByRole('button', { name: `Actions for ${DATASET.name}`, exact: true }).click();
    await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  } else {
    await studio
      .getByRole('button', { name: `${DATASET.name}, document menu`, exact: true })
      .click();
    await studio.getByRole('button', { name: 'Delete chart', exact: true }).click();
  }
  await expect.element(studio.getByText(`Deleted ${DATASET.name}.`, { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(studio.getByRole('link', { name: DATASET.name, exact: true })).toBeVisible();
  location.hash = chartHash(id, { name: 'data' });
  await expect
    .element(unavailable(studio).getByRole('link', { name: 'Search public data' }))
    .toBeVisible();
  await expect.element(saved(studio)).not.toBeInTheDocument();
  expect(JSON.stringify(sessionStorage)).not.toContain(QUESTION);
});
