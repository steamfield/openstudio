/** A public-data draft's search, kept in the tab that started it and offered again on reopening. */

import { pendingTableProject } from '@openstudio/core/new-chart';
import { StoreFolderChangedError } from '@openstudio/library/errors';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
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
import { renderStudio } from '../test/studio';
import { CONNECT_RESUME } from './connect-names';
import { stageOpeningSearch, takeOpeningSearch } from './opening-search';
import { openSessionOwner, pendingOwner } from './pending-owner';
import {
  claimPendingSearches,
  forgetPendingRequest,
  keepPendingRequest,
  readPendingRequest,
} from './pending-request';
import { FIND_DATA_RESUME_KEY } from './request';

type Studio = Awaited<ReturnType<typeof buildFindDataChart>>;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

it('leaving the moment Use this dataset opens the chart still keeps its search', async () => {
  await findDataKeys();
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  stubFindDataModel([]);
  const studio = await renderStudio({ hash: '#/new/find' });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  const opened = Promise.withResolvers<string>();
  let openingState: unknown;
  const leave = () => {
    const route = parseAppRoute(location.hash);
    if (route.name !== 'chart') return;
    removeEventListener('hashchange', leave);
    openingState = history.state;
    // Before the editor has read the chart, so only what Use this dataset kept remains.
    location.hash = '#/';
    opened.resolve(route.id);
  };
  addEventListener('hashchange', leave);
  onTestFinished(() => removeEventListener('hashchange', leave));
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  const id = await opened.promise;
  // Back can revisit this entry even after the author has discarded the saved search.
  expect(openingState).toBeNull();
  await expect.element(studio.getByRole('link', { name: DATASET.name, exact: true })).toBeVisible();
  location.hash = chartHash(id, { name: 'data' });
  await expect
    .element(saved(studio).getByRole('button', { name: 'Resume search', exact: true }))
    .toBeVisible();
});

it('discarding the kept search does not offer it on the next reopen', async () => {
  const { studio, id } = await startDraft();
  await reopen(studio, id);
  await saved(studio).getByRole('button', { name: 'Discard search', exact: true }).click();
  await expect.element(saved(studio)).not.toBeInTheDocument();
  await reopen(studio, id);
  await expect
    .element(unavailable(studio).getByRole('link', { name: 'Search public data' }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Import data', exact: true }))
    .toBeVisible();
  await expect.element(saved(studio)).not.toBeInTheDocument();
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
    .element(unavailable(studio).getByRole('link', { name: 'Search public data' }))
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
    .toHaveAttribute('href', `#/new/find?chart=${id}`);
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
  const owner = await pendingOwner({ kind: 'browser' }, null);
  if (!owner) throw new Error('A browser library always has an owner.');
  const scope = { chartId: id, ...owner };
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
  const a = await pendingOwner(server, 'session-a');
  const b = await pendingOwner(server, 'session-b');
  if (!a || !b) throw new Error('Web Crypto is missing from the browser test.');
  const first = { chartId: 'chart-1', ...a };
  const second = { chartId: 'chart-1', ...b };
  expect(keepPendingRequest(first, FIND_REQUEST)).toBe(true);
  expect(readPendingRequest(first)).toEqual({ kind: 'found', request: FIND_REQUEST });
  expect(readPendingRequest(second)).toEqual({ kind: 'none' });
  expect(readPendingRequest(first)).toEqual({ kind: 'none' });
  expect(JSON.stringify({ ...sessionStorage })).not.toContain('session-a');
  forgetPendingRequest('chart-1');
});

it.each(['editor', 'library'])(
  'Undo after deleting a draft from the %s brings back its question',
  async (surface) => {
    const { studio, id } = await startDraft();
    await reopen(studio, id);
    await expect.element(saved(studio)).toBeVisible();
    if (surface === 'library') {
      location.hash = '#/';
      await studio
        .getByRole('button', { name: `Actions for ${DATASET.name}`, exact: true })
        .click();
      await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
    } else {
      await studio
        .getByRole('button', { name: `${DATASET.name}, document menu`, exact: true })
        .click();
      await studio.getByRole('button', { name: 'Delete chart', exact: true }).click();
    }
    await expect
      .element(studio.getByText(`Deleted ${DATASET.name}.`, { exact: true }))
      .toBeVisible();
    await studio.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect
      .element(studio.getByRole('link', { name: DATASET.name, exact: true }))
      .toBeVisible();
    location.hash = chartHash(id, { name: 'data' });
    await saved(studio).getByRole('button', { name: 'Resume search', exact: true }).click();
    await expect
      .element(
        studio
          .getByRole('region', { name: 'Assistant request', exact: true })
          .getByRole('textbox', { name: 'Request', exact: true }),
      )
      .toHaveValue(QUESTION);
  },
);

it('emptying the trash forgets the question of a deleted draft', async () => {
  const { studio, id } = await startDraft();
  await reopen(studio, id);
  await expect.element(saved(studio)).toBeVisible();
  location.hash = '#/';
  await studio.getByRole('button', { name: `Actions for ${DATASET.name}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect.element(studio.getByText(`Deleted ${DATASET.name}.`, { exact: true })).toBeVisible();
  expect(JSON.stringify(sessionStorage)).toContain(QUESTION);
  await studio.getByRole('link', { name: 'Trash', exact: true }).click();
  await studio.getByRole('button', { name: 'Empty trash' }).click();
  await studio.getByRole('dialog').getByRole('button', { name: 'Remove 1 chart' }).click();
  await expect.poll(() => JSON.stringify(sessionStorage)).not.toContain(QUESTION);
});

it('reopening a draft shows its saved search without first offering a fresh search', async () => {
  const { studio, id } = await startDraft();
  let fallbackShown = false;
  const watch = new MutationObserver(() => {
    if (unavailable(studio).query()) fallbackShown = true;
  });
  watch.observe(document.body, { childList: true, subtree: true });
  try {
    await reopen(studio, id);
    await expect.element(saved(studio)).toBeVisible();
  } finally {
    watch.disconnect();
  }
  expect(fallbackShown).toBe(false);
});

/** What another account left in this tab: a draft's search and both sign-in return paths. */
async function leaveAnotherOwnersSearches() {
  const other = await pendingOwner({ kind: 'server', host: 'studio.example' }, 'session-a');
  if (!other) throw new Error('Web Crypto is missing from the browser test.');
  claimPendingSearches(other);
  keepPendingRequest({ chartId: 'their-draft', ...other }, FIND_REQUEST);
  sessionStorage.setItem(
    FIND_DATA_RESUME_KEY,
    JSON.stringify({ chartId: 'their-draft', request: FIND_REQUEST }),
  );
  sessionStorage.setItem(
    CONNECT_RESUME,
    JSON.stringify({ surface: 'chart', chartId: 'their-draft', request: FIND_REQUEST }),
  );
  expect(Object.values(sessionStorage).filter((value) => value.includes(QUESTION))).toHaveLength(3);
}

it('opening the library removes another owner’s searches and sign-in returns from the tab', async () => {
  await leaveAnotherOwnersSearches();
  const studio = await renderStudio({ hash: '#/' });
  await expect.element(studio.getByRole('banner')).toBeVisible();
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(QUESTION);
  expect(Object.keys(sessionStorage)).not.toContain(FIND_DATA_RESUME_KEY);
  expect(Object.keys(sessionStorage)).not.toContain(CONNECT_RESUME);
});

it('a served library opened again for the same owner keeps the sign-in returns', async () => {
  const server = { kind: 'server', host: 'studio.example' } as const;
  const own = await pendingOwner(server, 'session-a');
  const next = await pendingOwner(server, 'session-b');
  if (!own || !next) throw new Error('Web Crypto is missing from the browser test.');
  claimPendingSearches(own);
  const findData = JSON.stringify({ chartId: 'my-draft', request: FIND_REQUEST });
  const connect = JSON.stringify({ surface: 'chart', chartId: 'my-draft', request: FIND_REQUEST });
  sessionStorage.setItem(FIND_DATA_RESUME_KEY, findData);
  sessionStorage.setItem(CONNECT_RESUME, connect);
  claimPendingSearches(own);
  expect([
    sessionStorage.getItem(FIND_DATA_RESUME_KEY),
    sessionStorage.getItem(CONNECT_RESUME),
  ]).toEqual([findData, connect]);
  claimPendingSearches(next);
  expect([
    sessionStorage.getItem(FIND_DATA_RESUME_KEY),
    sessionStorage.getItem(CONNECT_RESUME),
  ]).toEqual([null, null]);
});

it('a served library drops unowned sign-in returns left before session tracking', async () => {
  const owner = await pendingOwner({ kind: 'server', host: 'studio.example' }, 'session-b');
  if (!owner) throw new Error('Web Crypto is missing from the browser test.');
  sessionStorage.setItem(
    FIND_DATA_RESUME_KEY,
    JSON.stringify({ chartId: 'their-draft', request: FIND_REQUEST }),
  );
  sessionStorage.setItem(
    CONNECT_RESUME,
    JSON.stringify({ surface: 'chart', chartId: 'their-draft', request: FIND_REQUEST }),
  );
  claimPendingSearches(owner);
  expect([
    sessionStorage.getItem(FIND_DATA_RESUME_KEY),
    sessionStorage.getItem(CONNECT_RESUME),
  ]).toEqual([null, null]);
});

it('a served library without Web Crypto keeps no search', async () => {
  await leaveAnotherOwnersSearches();
  vi.stubGlobal('crypto', {});
  const token = { currentToken: () => 'session-b', refreshToken: async () => null };
  const owner = await openSessionOwner({
    location: { kind: 'server', host: 'studio.example' },
    token,
  });
  vi.unstubAllGlobals();
  expect(owner).toBeNull();
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(QUESTION);
});

it('changing session before the editor opens invalidates the initial search', async () => {
  let value = 'session-a';
  const owner = await openSessionOwner({
    location: { kind: 'server', host: 'studio.example' },
    token: { currentToken: () => value, refreshToken: async () => value },
  });
  if (!owner) throw new Error('Web Crypto is missing from the browser test.');
  stageOpeningSearch('draft', FIND_REQUEST, owner);
  value = 'session-b';
  expect(takeOpeningSearch('draft')).toBeNull();
});

it('the page’s owner stops applying once its session is replaced or its folder changes', async () => {
  let value = 'session-a';
  let folderChanged = false;
  const token = {
    currentToken() {
      if (folderChanged) throw new StoreFolderChangedError();
      return value;
    },
    refreshToken: async () => value,
  };
  const owner = await openSessionOwner({
    location: { kind: 'server', host: 'studio.example' },
    token,
  });
  if (!owner) throw new Error('Web Crypto is missing from the browser test.');
  expect(owner.current()).toBe(true);
  value = 'session-b';
  expect(owner.current()).toBe(false);
  value = 'session-a';
  expect(owner.current()).toBe(true);
  folderChanged = true;
  expect(owner.current()).toBe(false);
});

it('a tab that refuses storage from the start still opens a draft and reopens it with a fresh search', async () => {
  await findDataKeys();
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  stubFindDataModel([]);
  vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
    throw new DOMException('The tab refused storage.', 'SecurityError');
  });
  const studio = await buildFindDataChart();
  await expect
    .element(studio.getByRole('heading', { name: `Waiting for data from ${DATASET.name}` }))
    .toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route?.name !== 'chart') throw new Error(`Expected a chart route, got ${location.hash}`);
  await reopen(studio, route.id);
  await expect
    .element(unavailable(studio).getByRole('link', { name: 'Search public data', exact: true }))
    .toBeVisible();
  await expect.element(saved(studio)).not.toBeInTheDocument();
});
