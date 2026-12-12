/** Final-review regressions through the real discovery/editor/assistant surfaces. */
import { beforeAll, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { App } from '../app/App';
import { parseAppRoute } from '../app/routes';
import { OPENDATA_EXPIRED_COPY } from '../opendata/copy';
import { FIND_DATA_RESUME_KEY } from '../opendata/request';
import {
  changeProvider,
  forgetProvider,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import { paste } from '../test/clipboard';
import {
  buildFindDataChart,
  DATASET,
  FIND_REQUEST,
  findDataKeys,
  modelText,
  OD_KEY,
  proposalAnswers,
  QUESTION,
  RESULT,
  sendFindData,
  stubFindDataModel,
} from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import { CONNECT_EMAIL, connectedResponse, fakeOpenDataPopup } from '../test/opendata-connect';
import { OPENDATA_KEY_COPY, USE_DATA_COPY } from './assistant-copy';
import { OPENROUTER_CALLBACK_KEY, OPENROUTER_SESSION_KEY } from './keys/openrouter-names';
import { forgetKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
beforeEach(async () => {
  await forgetKey('openrouter');
  onTestFinished(() => forgetKey('openrouter'));
});
function network() {
  return stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
}
function tokenColor(token: string) {
  const sample = document.createElement('span');
  sample.style.color = `var(${token})`;
  document.body.append(sample);
  const color = getComputedStyle(sample).color;
  sample.remove();
  return color;
}

it('shows expiry outside the paste disclosure and clears it after reconnecting', async () => {
  await findDataKeys();
  stubFindDataModel([proposalAnswers()[0], ...proposalAnswers()]);
  let expired = true;
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      expired
        ? Response.json({ detail: 'Expired key' }, { status: 401 })
        : Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('alert')).toHaveTextContent(OPENDATA_EXPIRED_COPY);
  await expect.element(panel.getByLabelText(OPENDATA_KEY_COPY)).not.toBeVisible();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Paste a key instead' }).click();
  expect(
    panel
      .getByText(OPENDATA_EXPIRED_COPY, { exact: true })
      .elements()
      .map((item) => item.textContent),
  ).toEqual([OPENDATA_EXPIRED_COPY]);
  expired = false;
  await panel.getByLabelText(OPENDATA_KEY_COPY).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await sendFindData(studio);
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
});

it('displays a no-match reply, keeps OpenData connected and lets the author ask differently', async () => {
  await findDataKeys();
  const reply = 'This dataset has no city-level rents. Try asking about states.';
  const model = stubFindDataModel([() => modelText(reply), ...proposalAnswers()]);
  network();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByText(reply, { exact: true })).toBeVisible();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Disconnect', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('link', { name: 'Sign up for OpenData (free) to use this data' }))
    .not.toBeInTheDocument();
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('textbox', { name: 'Describe what you want to show', exact: true }))
    .not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Ask differently', exact: true }).click();
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  expect(model.bodies[1].messages).toEqual([
    ...model.bodies[0].messages,
    { role: 'assistant', content: reply },
    { role: 'user', content: QUESTION },
  ]);
  await expect.element(panel.getByText(reply, { exact: true })).not.toBeInTheDocument();
});

it('clears a rejected pasted key before showing model setup', async () => {
  await findDataKeys({ openData: false, model: false });
  network();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Paste a key instead' }).click();
  await panel.getByLabelText(OPENDATA_KEY_COPY).fill('bad-key');
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('That doesn’t look like an OpenData key. It starts with od_live_.');
  await expect
    .element(panel.getByLabelText(OPENDATA_KEY_COPY))
    .toHaveAttribute('aria-invalid', 'true');
  await panel.getByLabelText(OPENDATA_KEY_COPY).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
});

it.each([
  'plan',
  'no-data',
  'expired-revision',
] as const)('setup owns the primary action: %s', async (kind) => {
  const hasProposal = kind !== 'no-data';
  await findDataKeys({ openData: hasProposal });
  stubFindDataModel(hasProposal ? [...proposalAnswers(), proposalAnswers()[0]] : []);
  let expired = false;
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      expired
        ? Response.json({ detail: 'Expired key' }, { status: 401 })
        : Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  if (hasProposal) await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const action = panel.getByRole('button', {
    name: hasProposal ? USE_DATA_COPY : 'Connect OpenData',
    exact: true,
  });
  await expect.element(action).toBeEnabled();
  await expect
    .poll(() => getComputedStyle(action.element()).backgroundColor)
    .toBe(tokenColor('--accent'));
  if (kind === 'expired-revision') {
    expired = true;
    await panel.getByRole('textbox', { name: 'Request' }).fill('Only show 2025');
    await panel.getByRole('button', { name: 'Send', exact: true }).click();
    await expect.element(panel.getByRole('alert')).toHaveTextContent(OPENDATA_EXPIRED_COPY);
    const connect = panel.getByRole('button', { name: 'Connect OpenData', exact: true });
    await expect.element(connect).toBeEnabled();
    await expect
      .poll(() => getComputedStyle(connect.element()).backgroundColor)
      .toBe(tokenColor('--accent'));
    await expect
      .poll(() => getComputedStyle(action.element()).backgroundColor)
      .not.toBe(tokenColor('--accent'));
    await expect.element(action).toBeDisabled();
    await expect.element(panel.getByRole('textbox', { name: 'Request' })).toBeDisabled();
    return;
  }
  await changeProvider(studio);
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  expect(
    getComputedStyle(panel.getByRole('button', { name: 'Sign in with OpenRouter' }).element())
      .backgroundColor,
  ).toBe(tokenColor('--accent'));
  await expect
    .poll(() => getComputedStyle(action.element()).backgroundColor)
    .not.toBe(tokenColor('--accent'));
  if (hasProposal) {
    await expect.element(action).toBeDisabled();
    await expect.element(panel.getByRole('textbox', { name: 'Request' })).not.toBeInTheDocument();
  }
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(action).toBeEnabled();
  await expect
    .poll(() => getComputedStyle(action.element()).backgroundColor)
    .toBe(tokenColor('--accent'));
});

it('forgetting the model reopens step two while keeping the data plan', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  network();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  await forgetProvider(studio);
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  await expect.element(panel.getByRole('region', { name: 'Data plan' })).toBeVisible();
  await expect.element(panel.getByText('Connected', { exact: true })).toBeVisible();
});

it.each([
  'use',
  'paste',
] as const)('retires the OpenData success message after %s ends find-data', async (ending) => {
  await findDataKeys({ openData: false });
  stubFindDataModel([...proposalAnswers(), () => modelText('Choose a chart.')]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
    '/v1/auth/app-keys': connectedResponse,
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('region', { name: 'Find data steps' })).toBeVisible();
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.reply();
  await sendFindData(studio);
  const success = panel.getByText('OpenData and Custom endpoint connected', { exact: true });
  await expect.element(success).toBeVisible();
  await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('dialog', { name: 'Provider, key and cost' })
        .getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }),
    )
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  if (ending === 'use') await panel.getByRole('button', { name: USE_DATA_COPY }).click();
  else {
    await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
    await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
    await studio
      .getByRole('dialog', { name: 'Start with your data' })
      .getByRole('button', { name: 'Preview your data' })
      .click();
  }
  await expect.element(panel.getByRole('region', { name: 'Data plan' })).not.toBeInTheDocument();
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('region', { name: 'Find data steps' }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(success).not.toBeInTheDocument();
});

it('stops the data run inside its panel and disables Retry in a viewer', async () => {
  await findDataKeys();
  stubFindDataModel([proposalAnswers()[0]]);
  let signal: AbortSignal | undefined;
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': (_request, next) => {
      signal = next;
      return untilAborted(next);
    },
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.poll(() => signal !== undefined).toBe(true);
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await panel.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('Stopped searching for data.Retry');
  expect(signal?.aborted).toBe(true);
  const retry = panel.getByRole('button', { name: 'Retry', exact: true });
  await expect.element(retry).toBeEnabled();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart route');
  await holdChartLock(route.id, true);
  await expect.element(retry).toBeDisabled();
});

it('the plan reports imported rows and formats inferred numeric fields', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: 999, types: ['VARCHAR', 'INT'] }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const plan = studio.getByRole('region', { name: 'Data plan' });
  await expect.element(plan.getByText('9 rows · 2 columns', { exact: true })).toBeVisible();
  const table = plan.getByRole('grid', { name: 'First 8 rows' });
  const values = table.getByRole('gridcell', { name: '1200', exact: true });
  await expect.element(values).toBeVisible();
  expect(getComputedStyle(values.element()).justifyContent).toBe('flow-end');
  expect(getComputedStyle(values.element()).fontFamily).toContain('IBM Plex Mono');
});

it.each([
  'matching',
  'other-chart',
  'malformed',
  'wrong-type',
  'unsafe-link',
  'denied',
  'failed',
  'viewer',
] as const)('model same-tab return handles a %s saved data request', async (kind) => {
  await findDataKeys({ model: false });
  network();
  const studio = await buildFindDataChart();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart route');
  await studio.rerender(<p>Leaving for model sign-in</p>);
  await expect
    .element(studio.getByText('Leaving for model sign-in', { exact: true }))
    .toBeVisible();
  sessionStorage.setItem(
    FIND_DATA_RESUME_KEY,
    kind === 'malformed'
      ? '{'
      : JSON.stringify({
          chartId: ['matching', 'denied', 'failed', 'viewer'].includes(kind)
            ? route.id
            : 'another-chart',
          request:
            kind === 'wrong-type'
              ? { ...FIND_REQUEST, summary: null }
              : kind === 'unsafe-link'
                ? {
                    ...FIND_REQUEST,
                    summary: { ...FIND_REQUEST.summary, pageUrl: 'javascript:alert(1)' },
                  }
                : FIND_REQUEST,
        }),
  );
  sessionStorage.setItem(
    OPENROUTER_SESSION_KEY,
    JSON.stringify({ verifier: 'v'.repeat(43), state: 'model-state', returnTo: location.href }),
  );
  sessionStorage.setItem(
    OPENROUTER_CALLBACK_KEY,
    JSON.stringify(
      kind === 'denied'
        ? { error: 'access_denied', state: 'model-state' }
        : { code: 'returned-model-code', state: 'model-state' },
    ),
  );
  const original = globalThis.fetch;
  const userQuestions: unknown[] = [];
  const exchange = Promise.withResolvers<Response>();
  const exchanging = Promise.withResolvers<void>();
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.url === 'https://openrouter.ai/api/v1/auth/keys') {
      if (kind === 'viewer') {
        exchanging.resolve();
        return exchange.promise;
      }
      if (kind === 'failed')
        return Response.json({ error: { message: 'Approval was refused.' } }, { status: 400 });
      return Response.json({ key: 'openrouter-test-key' });
    }
    if (request.url.startsWith('https://openrouter.ai/api/v1/')) {
      if (request.method === 'GET')
        return Response.json({
          data: [{ id: 'test-model', name: 'Test model', supported_parameters: ['tools'] }],
        });
      const body = await request.json();
      userQuestions.push(
        body.messages.filter((message: { role: string }) => message.role === 'user'),
      );
      return modelText('No matching data. Try another question.');
    }
    return original(input, init);
  });
  onTestFinished(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });
  // Recreate the mounted app at its saved chart URL, as the external callback return does.
  await studio.rerender(<App />);
  if (kind === 'viewer') {
    await exchanging.promise;
    await holdChartLock(route.id, true);
    await expect
      .element(studio.getByRole('region', { name: 'Read-only notice', exact: true }))
      .toBeVisible();
    exchange.resolve(Response.json({ key: 'openrouter-test-key' }));
  }
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  if (kind === 'matching') {
    const request = panel.getByRole('textbox', { name: 'Request', exact: true });
    await expect.element(request).toHaveValue(QUESTION);
    expect(userQuestions).toEqual([]);
    await panel
      .getByRole('region', { name: 'Assistant request' })
      .getByRole('button', { name: 'Model: Choose a model', exact: true })
      .click();
    await studio
      .getByRole('listbox')
      .getByRole('option', { name: 'Test model', exact: true })
      .click();
    await sendFindData(studio);
    await expect
      .element(panel.getByText('No matching data. Try another question.', { exact: true }))
      .toBeVisible();
    expect(userQuestions).toEqual([
      [{ role: 'user', content: `${QUESTION}\n\nChosen dataset: ${DATASET.ref}\n${DATASET.name}` }],
    ]);
  } else if (kind === 'denied' || kind === 'failed' || kind === 'viewer') {
    if (kind !== 'viewer')
      await expect.element(panel.getByRole('region', { name: 'Find data steps' })).toBeVisible();
    if (kind === 'viewer') {
      await expect
        .element(panel.getByText('This chart is read-only in this tab.', { exact: true }))
        .toBeVisible();
      await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
      await expect
        .element(studio.getByRole('button', { name: 'Disconnect OpenData', exact: true }))
        .toBeDisabled();
      await studio.userEvent.keyboard('{Escape}');
      await expect
        .element(panel.getByRole('button', { name: 'Retry', exact: true }))
        .not.toBeInTheDocument();
    } else {
      await expect
        .element(panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }))
        .toBeVisible();
      await expect
        .element(panel.getByRole('alert'))
        .toHaveTextContent(
          kind === 'denied'
            ? 'OpenRouter sign-in did not match this tab. Start sign-in again.'
            : 'Approval was refused.',
        );
    }
    await expect
      .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
      .toBeDisabled();
    expect(userQuestions).toEqual([]);
  } else {
    await expect
      .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
      .toBeVisible();
    expect(userQuestions).toEqual([]);
    if (['malformed', 'wrong-type', 'unsafe-link'].includes(kind))
      await expect
        .element(panel.getByRole('alert'))
        .toHaveTextContent('The saved data request could not be read. Choose the dataset again.');
  }
  expect(sessionStorage.getItem(FIND_DATA_RESUME_KEY)).toBeNull();
  expect(sessionStorage.getItem(OPENROUTER_SESSION_KEY)).toBeNull();
  expect(sessionStorage.getItem(OPENROUTER_CALLBACK_KEY)).toBeNull();
});

it('saves the current data question before same-tab model sign-in and removes it if navigation fails', async () => {
  await findDataKeys({ model: false });
  network();
  vi.spyOn(window, 'open').mockReturnValue(null);
  onTestFinished(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  const studio = await buildFindDataChart();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart route');
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('Allow popups or open OpenRouter in this tab.');
  let saved: unknown;
  vi.spyOn(crypto, 'getRandomValues').mockImplementation(() => {
    saved = JSON.parse(sessionStorage.getItem(FIND_DATA_RESUME_KEY) ?? 'null');
    throw new DOMException('Randomness unavailable', 'OperationError');
  });
  await panel.getByRole('button', { name: 'Open OpenRouter in this tab', exact: true }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('OpenRouter sign-in could not finish. Start sign-in again.');
  expect(saved).toEqual({ chartId: route.id, request: FIND_REQUEST });
  expect(sessionStorage.getItem(FIND_DATA_RESUME_KEY)).toBeNull();
  expect(sessionStorage.getItem(OPENROUTER_SESSION_KEY)).toBeNull();
});

it('keeps stored OpenData connection metadata and reconnection controls after a sign-up refusal', async () => {
  await findDataKeys();
  stubFindDataModel([proposalAnswers()[0]]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      Response.json(
        { detail: 'Create an account to continue.', reason: 'signup_required' },
        { status: 429 },
      ),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('Create an account to continue.');
  await expect.element(panel.getByText('Connected', { exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Disconnect', exact: true }))
    .toBeEnabled();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .toBeEnabled();
});

it('continues the no-match conversation with a rephrased question', async () => {
  await findDataKeys();
  const reply = 'No city-level data fits. Ask about states instead.';
  const rephrase = 'Compare rents across states since 2015';
  const model = stubFindDataModel([() => modelText(reply), ...proposalAnswers()]);
  network();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByText(reply, { exact: true })).toBeVisible();
  const input = panel.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(input).toBeEnabled();
  expect(
    panel
      .getByRole('button', { name: /^(Send|Ask differently)$/ })
      .elements()
      .map((button) => button.getAttribute('aria-label') ?? button.textContent),
  ).toEqual(['Ask differently', 'Send']);
  await expect
    .poll(
      () =>
        getComputedStyle(
          panel.getByRole('button', { name: 'Ask differently', exact: true }).element(),
        ).backgroundColor,
    )
    .not.toBe(tokenColor('--accent'));
  await input.fill(rephrase);
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  expect(model.bodies[1].messages).toEqual([
    ...model.bodies[0].messages,
    { role: 'assistant', content: reply },
    { role: 'user', content: rephrase },
  ]);
});
