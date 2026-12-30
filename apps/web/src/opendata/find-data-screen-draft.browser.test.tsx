/** Choosing a dataset or pasting a table into an existing waiting chart. */
import { newChartFromText, pendingTableProject } from '@openstudio/core/new-chart';
import { serializeProject } from '@openstudio/core/project';
import { recordFor } from '@openstudio/library/chart-record';
import { beforeAll, expect, test } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { getOpenDataKey } from '../assistant/keys/vault';
import { openStore } from '../store/open-store';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import { paste } from '../test/clipboard';
import {
  buildFindDataChart,
  DATASET,
  FIND_REQUEST,
  findDataKeys,
  OD_KEY,
  QUESTION,
} from '../test/find-data';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { modelText, stubFindDataModel } from '../test/network/models';
import { refuseRequests } from '../test/network/studio-server';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import {
  connectedResponse,
  fakeOpenDataPopup,
  savedOpenDataReturn,
} from '../test/opendata-connect';
import { openedChartId } from '../test/opened-chart-id';
import { renderStudio, setHash } from '../test/studio';
import { CONNECT_RESUME, CONNECT_SESSION } from './connect-names';
import { BUILD, DISCOVER, SEARCH_BOX, search, TABLE } from './find-data-search.test-support';
import { pendingOwner } from './pending-owner';
import { readPendingRequest } from './pending-request';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
const title = 'Housing costs';
const missing =
  'This browser does not have your original question. Choose a dataset and ask again.';
const connected =
  'The assistant shows any connection it still needs. Press Send, then choose Use this data. Nothing goes to the model until you press Send. You can also paste a table into the draft without connecting.';

async function waiting() {
  const studio = await renderStudio({ hash: '#/data', project: pendingTableProject(title) });
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart.');
  const { store } = await openStore();
  const id = route.id;
  const before = await store.get(id);
  if (!before) throw new Error('Expected the waiting chart.');
  const link = studio
    .getByRole('region', { name: 'Data search unavailable' })
    .getByRole('link', SEARCH_BOX);
  return { studio, store, id, before, link, hash: `#/new/find?chart=${id}` };
}

test('choosing another dataset keeps one unchanged chart and waits for Send', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  const { requests } = stubOpenData({ [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]) });
  const { studio, store, id, before, link, hash } = await waiting();
  await expect.element(link).toHaveAttribute('href', hash);
  await link.click();
  await expect.element(studio.getByText(missing, { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue(title);
  expect(requests).toEqual([]);
  await search(studio, QUESTION);
  const use = studio.getByRole('button', BUILD);
  await expect.element(use).toHaveAccessibleDescription(connected);
  expect(location.hash).toBe(hash);
  expect(await store.list()).toEqual([before.meta]);
  await use.click();
  await expect
    .element(
      studio.getByRole('heading', { name: `Waiting for data from ${DATASET.name}`, exact: true }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  await expect
    .element(studio.getByRole('button', { name: `${title}, document menu`, exact: true }))
    .toBeVisible();
  expect(location.hash).toBe(`#/chart/${id}/data`);
  expect(await store.list()).toEqual([before.meta]);
  expect(await store.get(id)).toEqual(before);
  expect(readPendingRequest({ library: 'browser', owner: 'local', chartId: id })).toEqual({
    kind: 'found',
    request: FIND_REQUEST,
  });
  expect(requests).toEqual([
    {
      method: 'POST',
      path: DISCOVER,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${OD_KEY}`,
      },
      body: { queries: [QUESTION], limit_per_query: 10 },
    },
  ]);
  expect(model.bodies).toEqual([]);
});

test('the assistant offers the same draft instead of chat and Back returns to Data', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  const { studio, id, hash, store, before } = await waiting();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const choice = panel.getByRole('link', SEARCH_BOX);
  await expect.element(choice).toHaveAttribute('href', hash);
  await expect
    .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
    .not.toBeInTheDocument();
  await choice.click();
  await studio.getByRole('link', { name: 'Back to chart', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Data search unavailable' }))
    .toBeVisible();
  expect(location.hash).toBe(`#/chart/${id}/data`);
  expect(await store.list()).toEqual([before.meta]);
});

test('reloading a draft find link offers only the title without submitting it', async () => {
  const { requests } = stubOpenData({ [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]) });
  const studio = await renderStudio({
    project: pendingTableProject(title),
    beforeMount() {
      const route = parseAppRoute(location.hash);
      if (route.name !== 'chart') throw new Error('Expected a chart.');
      setHash(`#/new/find?chart=${route.id}&q=private`);
    },
  });
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue(title);
  await search(studio, 'rent');
  await expect
    .element(studio.getByRole('button', BUILD))
    .toHaveAccessibleDescription(`Connect OpenData to get rows. ${connected}`);
  expect(requests.map((r) => r.body)).toEqual([{ queries: ['rent'], limit_per_query: 10 }]);
});

test('a same-tab connection returns to the draft and retries only the submitted question', async () => {
  await findDataKeys({ openData: false, model: false });
  const { requests } = stubOpenData({
    [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const { studio, hash, id, store, before } = await waiting();
  savedOpenDataReturn();
  location.hash = hash;
  await expect.element(studio.getByRole('button', BUILD)).toHaveAccessibleDescription(connected);
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue('rent by state');
  expect(requests.map(({ path, body }) => [path, path === DISCOVER ? body : null])).toEqual([
    ['/v1/auth/app-keys', null],
    [DISCOVER, { queries: ['rent by state'], limit_per_query: 10 }],
  ]);
  await studio.getByRole('button', BUILD).click();
  await expect
    .element(studio.getByRole('heading', { name: `Waiting for data from ${DATASET.name}` }))
    .toBeVisible();
  expect(location.hash).toBe(`#/chart/${id}/data`);
  expect(await store.list()).toEqual([before.meta]);
});

test('pasting a table on draft search opens the existing import review', async () => {
  const { studio, link, id, store } = await waiting();
  await link.click();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue(title);
  await paste(document.body, TABLE);
  const dialog = studio.getByRole('dialog', { name: 'Start with your data' });
  await expect.element(dialog.getByRole('textbox', { name: 'Or paste data' })).toHaveValue(TABLE);
  await dialog.getByRole('button', { name: 'Replace data', exact: true }).click();
  const grid = studio.getByRole('grid', { name: 'Data editor' });
  await expect.element(grid).toBeVisible();
  expect(
    grid
      .getByRole('gridcell')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Japan', '84.7', 'Brazil', '75.8']);
  expect(location.hash).toBe(`#/chart/${id}/data`);
  expect((await store.list()).map((chart) => chart.id)).toEqual([id]);
});

async function choosing(local = false) {
  stubOpenData({ [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]) });
  const studio = await renderStudio({
    hash: '#/data',
    project: pendingTableProject(title),
    store: local ? 'local' : undefined,
  });
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart.');
  const id = route.id;
  location.hash = `#/new/find?chart=${id}`;
  await search(studio, 'rent');
  const use = studio.getByRole('button', BUILD);
  await expect.element(use).toBeEnabled();
  const { store } = await openStore();
  return { studio, store, id, use };
}

test('a draft filled during search opens unchanged with the populated notice', async () => {
  const { studio, store, id, use } = await choosing();
  const meta = await store.getMeta(id);
  const project = newChartFromText(TABLE);
  await store.put(
    { meta: recordFor(project, meta, Date.now()), body: serializeProject(project) },
    { expectedRevision: meta?.revision },
  );
  const before = await store.get(id);
  await use.click();
  await expect
    .element(studio.getByText('This chart already has data.', { exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('grid', { name: 'Data editor' })).toBeVisible();
  expect(await store.get(id)).toEqual(before);
  expect(await store.list()).toEqual([before?.meta]);
});

test('another tab taking the lock during search leaves no request for takeover', async () => {
  const { studio, store, id, use } = await choosing();
  const before = await store.get(id);
  const release = await holdChartLock(id);
  await use.click();
  await expect.element(studio.getByRole('button', { name: 'Take over' })).toBeVisible();
  await release();
  await expect
    .element(studio.getByRole('region', { name: 'Data search unavailable' }))
    .toBeVisible();
  expect(await store.list()).toEqual([before?.meta]);
  expect(readPendingRequest({ library: 'browser', owner: 'local', chartId: id })).toEqual({
    kind: 'none',
  });
});

test('a viewer sees the waiting state without dataset actions', async () => {
  const { studio, link, id } = await waiting();
  await expect.element(link).toBeVisible();
  await holdChartLock(id, true);
  await expect.element(studio.getByRole('button', { name: 'Take over' })).toBeVisible();
  await expect
    .element(studio.getByText('This chart is waiting for data', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByText('Search public data', { exact: true }))
    .not.toBeInTheDocument();
});

test('an unknown draft opens the library with a missing chart notice', async () => {
  const studio = await renderStudio({ hash: '#/new/find?chart=missing' });
  await expect
    .element(studio.getByText('That chart is not in this browser.', { exact: true }))
    .toBeVisible();
  expect(location.hash).toBe('#/');
});

test('a draft moved to Trash before choosing cannot keep a search', async () => {
  const { studio, store, id, use } = await choosing();
  await store.delete(id, Date.now());
  await use.click();
  await expect
    .element(studio.getByText('That chart is not in this browser.', { exact: true }))
    .toBeVisible();
  expect(await store.list()).toEqual([]);
  expect(readPendingRequest({ library: 'browser', owner: 'local', chartId: id })).toEqual({
    kind: 'none',
  });
});

test('a changed session refuses the handoff after the library refreshes its token', async () => {
  const { studio, id, store, use } = await choosing(true);
  const before = await store.list();
  await studio.local?.restartWithToken();
  await use.click();
  await expect
    .element(
      studio.getByText('Your session changed. Reload the page and try again.', { exact: true }),
    )
    .toBeVisible();
  expect(location.hash).toBe(`#/chart/${id}/data`);
  expect(await (await openStore()).store.list()).toEqual(before);
});

test('an example search on an encoded draft link keeps the selected chart', async () => {
  const { requests } = stubOpenData({ [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]) });
  const { studio, id, store, before } = await waiting();
  location.hash = `#/new/find?chart=${id.replace('-', '%2D')}`;
  const example = 'Unemployment rate since 2000';
  await studio.getByRole('button', { name: example, exact: true }).click();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue(example);
  await studio.getByRole('button', BUILD).click();
  await expect
    .element(studio.getByRole('heading', { name: `Waiting for data from ${DATASET.name}` }))
    .toBeVisible();
  expect(location.hash).toBe(`#/chart/${id}/data`);
  expect(await store.list()).toEqual([before.meta]);
  expect(requests.map(({ body }) => body)).toEqual([{ queries: [example], limit_per_query: 10 }]);
});

test('Use your own data after a refused draft search returns to the existing chart', async () => {
  stubOpenData({ [DISCOVER]: () => Response.json({ detail: 'Search refused.' }, { status: 400 }) });
  const { studio, id, link, store, before } = await waiting();
  await link.click();
  await search(studio, QUESTION);
  await studio.getByRole('link', { name: 'Use your own data', exact: true }).click();
  await expect.element(link).toBeVisible();
  expect(location.hash).toBe(`#/chart/${id}/data`);
  expect(await store.list()).toEqual([before.meta]);
});

test('a workspace member can choose data for a colleague’s draft', async () => {
  const server = await accountsServer({ as: 'member' });
  const response = await server.as(server.accounts.admin.email).request('/charts/shared', {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: serializeProject(pendingTableProject(title)),
  });
  expect(response.status).toBe(200);
  const { store } = await openStore();
  const before = await store.list();
  stubOpenData({ [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]) });
  const studio = await renderStudio({ empty: true, hash: '#/chart/shared/data' });
  await studio.getByRole('link', SEARCH_BOX).click();
  await search(studio, QUESTION);
  await studio.getByRole('button', BUILD).click();
  await expect
    .element(studio.getByRole('heading', { name: `Waiting for data from ${DATASET.name}` }))
    .toBeVisible();
  expect(location.hash).toBe('#/chart/shared/data');
  expect(await store.list()).toEqual(before);
});

test('Connect again on a draft after a foreign return keeps the editable title without searching', async () => {
  await findDataKeys({ openData: false, model: false });
  const { requests } = stubOpenData({ '/v1/auth/app-keys': connectedResponse });
  const popup = fakeOpenDataPopup();
  const { studio, hash } = await waiting();
  savedOpenDataReturn();
  const saved = JSON.parse(sessionStorage.getItem(CONNECT_SESSION) ?? '{}');
  saved.attempt.owner = 'another';
  sessionStorage.setItem(CONNECT_SESSION, JSON.stringify(saved));
  location.hash = hash;
  const field = studio.getByRole('textbox', SEARCH_BOX);
  await expect.element(field).toHaveValue(title);
  await studio.getByRole('button', { name: 'Connect again' }).click();
  await popup.reply();
  await expect.poll(async () => (await getOpenDataKey())?.key).toBe(OD_KEY);
  await expect.element(studio.getByRole('button', { name: 'Open again' })).not.toBeInTheDocument();
  await expect.element(field).toHaveValue(title);
  expect(requests.map((r) => r.path)).toEqual(['/v1/auth/app-keys']);
});

test('a damaged question on a draft return keeps the editable title without searching', async () => {
  await findDataKeys({ openData: false, model: false });
  const { requests } = stubOpenData({ '/v1/auth/app-keys': connectedResponse });
  const { studio, hash } = await waiting();
  savedOpenDataReturn();
  sessionStorage.setItem(CONNECT_RESUME, '{');
  location.hash = hash;
  await studio.getByRole('alert').getByRole('button', { name: 'Details' }).click();
  await expect
    .element(
      studio.getByText('The saved OpenData request could not be read. Start again.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue(title);
  expect(requests.map((r) => r.path)).toEqual(['/v1/auth/app-keys']);
});

test('Find other data keeps the submitted question off the URL and fills the same draft', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText('Choose another dataset.')]);
  const { requests } = stubOpenData({ [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]) });
  const studio = await buildFindDataChart();
  const id = openedChartId();
  const { store } = await openStore();
  const before = await store.list();
  const field = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(field).toHaveValue(QUESTION);
  const question = 'Map rent & prices?';
  await field.fill(question);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const other = studio.getByRole('button', { name: 'Find other data' });
  await expect.element(other).toBeEnabled();
  const sent = structuredClone(model.bodies);
  await other.click();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue(question);
  expect(location.hash).toBe(`#/new/find?chart=${id}`);
  await expect.element(studio.getByText(missing, { exact: true })).not.toBeInTheDocument();
  expect(requests.map((r) => r.body)).toEqual([{ queries: [QUESTION], limit_per_query: 10 }]);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', BUILD).click();
  await expect.element(field).toHaveValue(question);
  expect(openedChartId()).toBe(id);
  expect(await store.list()).toEqual(before);
  expect(model.bodies).toEqual(sent);
});

test('a draft retries a readable question only after the same owner can be verified again', async () => {
  const server = await accountsServer();
  await findDataKeys({ openData: false, model: false });
  const { requests } = stubOpenData({
    '/v1/auth/app-keys': connectedResponse,
    [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]),
  });
  const popup = fakeOpenDataPopup();
  const { studio, hash } = await waiting();
  savedOpenDataReturn();
  const saved = JSON.parse(sessionStorage.getItem(CONNECT_SESSION) ?? '{}');
  Object.assign(
    saved.attempt,
    await pendingOwner({ kind: 'server', host: server.folder }, server.token),
  );
  sessionStorage.setItem(CONNECT_SESSION, JSON.stringify(saved));
  let unavailable = true;
  network.use(
    refuseRequests(
      'GET',
      (path) => path === './',
      { status: 503 },
      () => unavailable,
    ),
  );
  location.hash = hash;
  const retry = studio.getByRole('button', { name: 'Connect again' });
  await expect.element(retry).toBeEnabled();
  const field = studio.getByRole('textbox', SEARCH_BOX);
  await expect.element(field).toHaveValue(title);
  expect(requests).toEqual([]);
  unavailable = false;
  await retry.click();
  await popup.reply();
  await expect.element(field).toHaveValue('rent by state');
  await expect.element(studio.getByRole('button', BUILD)).toBeEnabled();
  expect(requests.map(({ path, body }) => [path, path === DISCOVER ? body : null])).toEqual([
    ['/v1/auth/app-keys', null],
    [DISCOVER, { queries: ['rent by state'], limit_per_query: 10 }],
  ]);
});
