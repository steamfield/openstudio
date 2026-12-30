/** Exercises connecting an OpenData account from step 1: the popup, the same-tab fallback and return, resume state, and Disconnect. */

import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { App } from '../app/App';
import { parseAppRoute } from '../app/routes';
import { CONNECT_CALLBACK, CONNECT_RESUME, CONNECT_SESSION } from '../opendata/connect-names';
import { openStore } from '../store/open-store';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdAutosave } from '../test/autosave';
import { renameDocument } from '../test/document-menu';
import {
  buildFindDataChart,
  findDataKeys,
  OD_KEY,
  proposalAnswers,
  QUESTION,
  RESULT,
  sendFindData,
  tabStorageBesideKeptSearch,
} from '../test/find-data';
import { MODEL_BASE, modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import {
  CONNECT_EMAIL,
  connectedResponse,
  fakeOpenDataPopup,
  savedOpenDataReturn,
  watchConnectConsole,
} from '../test/opendata-connect';
import { failChartWrites } from '../test/storage';
import { tokenColor } from '../test/token-color';
import { USE_DATA_COPY } from './assistant-copy';
import { openDataNetwork } from './find-data-panel.test-support';
import { getOpenDataKey, keepOpenDataKey, keyLines } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

it('connects from step 1, labels the account, resumes the request and keeps the key private', async () => {
  const consoleWatch = watchConnectConsole();
  await findDataKeys({ openData: false });
  const model = stubFindDataModel([...proposalAnswers(), () => modelText('Choose a chart.')]);
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect
    .element(
      panel.getByText(
        'Finish connecting in the OpenData window. If you closed it, open it again or paste a key.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await popup.reply();
  await sendFindData(studio);
  await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await expect
    .element(studio.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('heading', { name: 'Rent by state', exact: true }))
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  const kept = await getOpenDataKey();
  expect(kept).toEqual({
    key: OD_KEY,
    label: `••••${OD_KEY.slice(-4)}`,
    email: CONNECT_EMAIL,
    remembered: true,
  });
  expect(await keyLines()).toEqual([
    { provider: 'custom', label: '••••-key', remembered: false, baseUrl: MODEL_BASE },
  ]);
  expect(JSON.stringify(Object.entries(sessionStorage))).not.toContain(OD_KEY);
  expect(JSON.stringify(model.bodies)).not.toContain(OD_KEY);
  expect(panel.element().textContent).not.toContain(OD_KEY);
  expect(
    network.requests
      .filter((request) => JSON.stringify(request).includes(OD_KEY))
      .map((request) => ({ path: request.path, authorization: request.headers.authorization })),
  ).toEqual([
    { path: '/v1/query', authorization: `Bearer ${OD_KEY}` },
    { path: '/v1/query', authorization: `Bearer ${OD_KEY}` },
  ]);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  const { store } = await openStore();
  await panel.getByRole('button', { name: USE_DATA_COPY, exact: true }).click();
  await expect.poll(async () => await store.getAssistant(route.id)).not.toBeNull();
  expect(JSON.stringify(await store.getAssistant(route.id))).not.toContain(OD_KEY);
  const exchangeBody = network.requests.find(({ path }) => path === '/v1/auth/app-keys')?.body;
  if (
    !exchangeBody ||
    typeof exchangeBody !== 'object' ||
    !('code_verifier' in exchangeBody) ||
    typeof exchangeBody.code_verifier !== 'string'
  )
    throw new Error('Missing verifier');
  consoleWatch.expectPrivate(exchangeBody.code_verifier);
});

it('Disconnect forgets the account and returns step 1 to setup', async () => {
  await findDataKeys({ openData: false, model: false });
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.reply();
  await expect
    .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .toBeVisible();
  await panel.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .not.toBeInTheDocument();
  expect(await getOpenDataKey()).toBeNull();
});

it.each([
  ['missing code', { code: '' }, 'OpenData returned no code. Connect again.', false],
  ['denied', { error: 'access_denied' }, 'OpenData wasn’t connected.', false],
  ['expired code', { code: 'expired-code' }, 'This authorization code expired.', true],
  [
    'wrong state',
    { code: 'returned-code', state: 'wrong-state' },
    'OpenData connection did not match this tab. Connect again.',
    false,
  ],
])('refuses %s on step 1', async (_name, callback, message, exchange) => {
  await findDataKeys({ openData: false, model: false });
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': () =>
      Response.json({ detail: 'This authorization code expired.' }, { status: 400 }),
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.reply(callback);
  if (_name === 'denied') {
    await expect.element(panel.getByText(message, { exact: true })).toBeVisible();
    await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
    expect(getComputedStyle(panel.getByText(message, { exact: true }).element()).color).toBe(
      tokenColor('muted'),
    );
  } else await expect.element(panel.getByRole('alert')).toHaveTextContent(message);
  expect(
    network.requests
      .filter((request) => request.path === '/v1/auth/app-keys')
      .map(({ method, path, body }) => ({ method, path, body })),
  ).toEqual(
    exchange
      ? [
          {
            method: 'POST',
            path: '/v1/auth/app-keys',
            body: {
              code: 'expired-code',
              code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
            },
          },
        ]
      : [],
  );
  expect(await getOpenDataKey()).toBeNull();
});

it('aborts quietly on Cancel', async () => {
  await findDataKeys({ openData: false, model: false });
  const network = openDataNetwork();
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.address;
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.poll(popup.isClosed).toBe(true);
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .toBeVisible();
  await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
  expect(network.requests.map((request) => request.path)).toEqual(['/v1/discover/batch']);
});

it('offers a same-tab fallback when the connect popup is blocked', async () => {
  await findDataKeys({ openData: false, model: false });
  openDataNetwork();
  vi.spyOn(window, 'open').mockReturnValue(null);
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('Allow popups or connect OpenData in this tab.');
  await expect
    .element(panel.getByRole('button', { name: 'Connect in this tab', exact: true }))
    .toBeEnabled();
});

it('Disconnect preserves the plan and does not restart a run when remembered deletion fails', async () => {
  await findDataKeys({ openData: false });
  await keepOpenDataKey(OD_KEY, { remember: true });
  const model = stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('heading', { name: 'Rent by state', exact: true }))
    .toBeVisible();
  // The plan shows after the second of the run's three requests; wait for the run's last one.
  await expect.poll(() => model.bodies.length).toBe(proposalAnswers().length);
  const before = structuredClone(model.bodies);
  const deletion = vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(() => {
    throw new DOMException('Storage unavailable', 'UnknownError');
  });
  onTestFinished(() => {
    deletion.mockRestore();
  });
  await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await studio.getByRole('button', { name: 'Disconnect OpenData', exact: true }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent(
      'OpenStudio couldn’t forget the OpenData key. Try again or clear this site’s data.',
    );
  await expect
    .element(panel.getByRole('heading', { name: 'Rent by state', exact: true }))
    .toBeVisible();
  expect(model.bodies).toEqual(before);
  expect(await getOpenDataKey()).toEqual({
    key: OD_KEY,
    label: `••••${OD_KEY.slice(-4)}`,
    remembered: true,
  });
  deletion.mockRestore();
});

it.each([true, false])(
  'restores a chart request after a same-tab return and clears its saved state (approved: %s)',
  async (approved) => {
    await findDataKeys({ openData: false, model: false });
    const network = stubOpenData({
      '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
      '/v1/auth/app-keys': connectedResponse,
    });
    const studio = await buildFindDataChart();
    const route = parseAppRoute(location.hash);
    if (route.name !== 'chart') throw new Error('Expected chart');
    await studio.rerender(<p>Chart closed for navigation</p>);
    // The app unmounts only once this placeholder commits, so the next render mounts afresh.
    await expect
      .element(studio.getByText('Chart closed for navigation', { exact: true }))
      .toBeVisible();
    savedOpenDataReturn(
      route.id,
      approved
        ? { code: 'returned-code', state: 'saved-state' }
        : { error: 'access_denied', state: 'saved-state' },
    );
    await studio.rerender(<App />);
    const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
    if (approved) {
      await expect
        .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
        .toBeVisible();
      await expect
        .element(panel.getByRole('button', { name: 'Use an endpoint', exact: true }))
        .toBeVisible();
    } else {
      await expect
        .element(panel.getByText('OpenData wasn’t connected.', { exact: true }))
        .toBeVisible();
      await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
      await expect
        .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
        .toBeVisible();
    }
    expect(await tabStorageBesideKeptSearch(route.id)).toEqual({});
    expect(
      network.requests
        .filter(({ path }) => path === '/v1/auth/app-keys')
        .map(({ method, path, body }) => ({ method, path, body })),
    ).toEqual(
      approved
        ? [
            {
              method: 'POST',
              path: '/v1/auth/app-keys',
              body: { code: 'returned-code', code_verifier: 'a'.repeat(43) },
            },
          ]
        : [],
    );
  },
);

it('Disconnect aborts an active data request and returns to OpenData setup', async () => {
  await findDataKeys();
  const started = Promise.withResolvers<void>();
  stubFindDataModel([
    (_body, signal) => {
      started.resolve();
      return untilAborted(signal);
    },
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await started.promise;
  await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await studio.getByRole('button', { name: 'Disconnect OpenData', exact: true }).click();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .toBeVisible();
  await expect.element(panel.getByText('Connected', { exact: true })).not.toBeInTheDocument();
  expect(await getOpenDataKey()).toBeNull();
});

it('accepts the reply from a severed popup after focus returns to OpenStudio', async () => {
  await findDataKeys({ openData: false, model: false });
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.address;
  const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  onTestFinished(() => {
    focus.mockRestore();
  });
  popup.close();
  // A late callback is allowed even after OpenStudio regains focus. Time belongs to the browser.
  vi.advanceTimersByTime(1000);
  await popup.reply();
  await expect
    .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .toBeVisible();
});

it.each(['unreadable', 'another chart'])(
  'checks the originating draft independently of %s resume state',
  async (kind) => {
    await findDataKeys({ openData: false, model: false });
    const network = stubOpenData({
      '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
      '/v1/auth/app-keys': connectedResponse,
    });
    const studio = await buildFindDataChart();
    const route = parseAppRoute(location.hash);
    if (route.name !== 'chart') throw new Error('Expected chart');
    await studio.rerender(<p>Chart closed for navigation</p>);
    // The app unmounts only once this placeholder commits, so the next render mounts afresh.
    await expect
      .element(studio.getByText('Chart closed for navigation', { exact: true }))
      .toBeVisible();
    savedOpenDataReturn(kind === 'unreadable' ? route.id : 'another-chart');
    if (kind === 'unreadable') sessionStorage.setItem(CONNECT_RESUME, '{');
    await studio.rerender(<App />);
    const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
    if (kind === 'another chart') {
      await expect
        .element(panel.getByRole('alert'))
        .toHaveTextContent('OpenData connection did not match this tab. Connect again.');
      expect(await getOpenDataKey()).toBeNull();
      expect(network.requests.filter((r) => r.path === '/v1/auth/app-keys')).toEqual([]);
      expect(await tabStorageBesideKeptSearch(route.id)).toEqual({});
      return;
    }
    await expect
      .element(panel.getByRole('alert'))
      .toHaveTextContent('The saved OpenData request could not be read. Start again.');
    await expect
      .element(panel.getByText(`Connected to OpenData as ${CONNECT_EMAIL}`, { exact: true }))
      .toBeVisible();
    expect(await getOpenDataKey()).toEqual({
      key: OD_KEY,
      label: `••••${OD_KEY.slice(-4)}`,
      remembered: true,
      email: CONNECT_EMAIL,
    });
    expect(
      network.requests.filter(({ path }) => path === '/v1/auth/app-keys').map(({ body }) => body),
    ).toEqual([{ code: 'returned-code', code_verifier: 'a'.repeat(43) }]);
    expect(await tabStorageBesideKeptSearch(route.id)).toEqual({});
  },
);

it('shows finishing instead of another handoff while a same-tab exchange is pending', async () => {
  await findDataKeys({ openData: false, model: false });
  const exchange = Promise.withResolvers<Response>();
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': () => exchange.promise,
  });
  const studio = await buildFindDataChart();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  await studio.rerender(<p>Chart closed for navigation</p>);
  // The app unmounts only once this placeholder commits, so the next render mounts afresh.
  await expect
    .element(studio.getByText('Chart closed for navigation', { exact: true }))
    .toBeVisible();
  savedOpenDataReturn(route.id);
  await studio.rerender(<App />);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByText('Finishing OpenData connection', { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('button', { name: 'Paste a key instead', exact: true }))
    .not.toBeInTheDocument();
  exchange.resolve(connectedResponse());
  await expect
    .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .toBeVisible();
  expect(
    network.requests.filter(({ path }) => path === '/v1/auth/app-keys').map(({ body }) => body),
  ).toEqual([{ code: 'returned-code', code_verifier: 'a'.repeat(43) }]);
});

it('a failed chart flush keeps the OpenData handoff in this tab without saving credentials', async () => {
  await findDataKeys({ openData: false, model: false });
  openDataNetwork();
  vi.spyOn(window, 'open').mockReturnValue(null);
  onTestFinished(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  const studio = await buildFindDataChart();
  holdAutosave();
  failChartWrites();
  // A draft can be renamed before import. Annotation controls need real rows.
  await renameDocument(studio, 'Unsaved OpenData chart');
  await expect
    .element(
      studio.getByRole('button', { name: 'Unsaved OpenData chart, document menu', exact: true }),
    )
    .toBeVisible();
  const before = location.href;
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await panel.getByRole('button', { name: 'Connect in this tab', exact: true }).click();
  await expect
    .element(
      panel.getByText('The chart could not be saved. Try connecting in the popup again.', {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(location.href).toBe(before);
  expect(sessionStorage.getItem(CONNECT_SESSION)).toBeNull();
  expect(sessionStorage.getItem(CONNECT_RESUME)).toBeNull();
  expect(sessionStorage.getItem(CONNECT_CALLBACK)).toBeNull();
  const saved = JSON.stringify(Object.entries(sessionStorage));
  expect(saved).not.toContain(OD_KEY);
  expect(saved).not.toContain('model-test-key');
});

it('Open again closes the previous channel and keeps the question for Send', async () => {
  await findDataKeys({ openData: false });
  const model = stubFindDataModel([]);
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const first = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData' }).click();
  await first.address;
  const next = fakeOpenDataPopup();
  await panel.getByRole('button', { name: 'Open again' }).click();
  await expect.poll(first.isClosed).toBe(true);
  await first.reply({ code: 'obsolete' });
  await next.reply();
  await expect
    .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  expect(network.requests.filter((r) => r.path === '/v1/auth/app-keys').map((r) => r.body)).toEqual(
    [{ code: 'returned-code', code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) }],
  );
  expect(model.bodies).toEqual([]);
});

it('Paste a key instead ends consent before the author types', async () => {
  await findDataKeys({ openData: false, model: false });
  const network = openDataNetwork();
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData' }).click();
  await popup.address;
  await panel.getByRole('button', { name: 'Paste a key instead' }).click();
  await expect.poll(popup.isClosed).toBe(true);
  await popup.reply();
  await panel.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await expect.element(panel.getByText('Connected', { exact: true })).toBeVisible();
  expect(network.requests.map((r) => r.path)).toEqual(['/v1/discover/batch']);
  expect(await getOpenDataKey()).toEqual({
    key: OD_KEY,
    label: `••••${OD_KEY.slice(-4)}`,
    remembered: true,
  });
});

async function rejectedRevision(importPlan: boolean) {
  await findDataKeys();
  const question = 'Only show 2025';
  const model = stubFindDataModel([
    ...proposalAnswers(),
    ...(importPlan ? [() => modelTools([{ name: 'revise_opendata', input: { question } }])] : []),
    ...proposalAnswers().slice(0, 1),
  ]);
  let rejected = false;
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
    '/v1/query': () =>
      rejected
        ? Response.json({ detail: 'Expired key' }, { status: 401 })
        : Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const use = panel.getByRole('button', { name: 'Use this data', exact: true });
  await expect.element(use).toBeEnabled();
  if (importPlan) {
    await use.click();
    await panel.getByRole('button', { name: 'Change data', exact: true }).click();
  }
  rejected = true;
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill(question);
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  const connect = panel.getByRole('button', { name: 'Connect OpenData', exact: true });
  await expect.element(connect).toBeVisible();
  return { panel, request, use, connect, model, network, question };
}

it('Back to chat drops late consent and keeps the new chat draft', async () => {
  const popup = fakeOpenDataPopup();
  const { panel, request, connect, network, question } = await rejectedRevision(true);
  await connect.click();
  await popup.address;
  const back = panel.getByRole('button', { name: 'Back to chat' });
  await back.click();
  await request.fill('Change the chart title');
  await popup.reply();
  await expect.poll(popup.isClosed).toBe(true);
  expect(network.requests.filter(({ path }) => path === '/v1/auth/app-keys')).toEqual([]);
  expect(await getOpenDataKey()).toBeNull();
  await expect.element(back).not.toBeInTheDocument();
  await expect.element(panel.getByRole('log').getByText(question, { exact: true })).toBeVisible();
  await expect.element(request).toHaveValue('Change the chart title');
});

it.each(['paste', 'popup'])('keeps the finished plan after reconnecting by %s', async (method) => {
  const { panel, connect, use, model } = await rejectedRevision(false);
  const before = structuredClone(model.bodies);
  await expect.element(use).toBeDisabled();
  if (method === 'paste') {
    await panel.getByRole('button', { name: 'Paste a key instead' }).click();
    await panel.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
    await panel.getByRole('button', { name: 'Use this key' }).click();
  } else {
    const popup = fakeOpenDataPopup();
    await connect.click();
    await popup.reply();
  }
  await expect.element(use).toBeEnabled();
  await expect.element(panel.getByRole('heading', { name: 'Rent by state' })).toBeVisible();
  expect(model.bodies).toEqual(before);
});
