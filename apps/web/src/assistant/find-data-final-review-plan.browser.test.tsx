/** Exercises the find-data plan after a run: Stop, imported rows, same-tab model sign-in, sign-up refusals and no-match replies. */

import { sseResponse } from '@openstudio/assistant/test/sse';
import { outlineQuery } from '@openstudio/core/opendata/query-outline';
import { beforeAll, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { App } from '../app/App';
import { parseAppRoute } from '../app/routes';
import { FIND_DATA_RESUME_KEY } from '../opendata/request';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
  buildFindDataChart,
  CHOSEN_RENTS,
  FIND_REQUEST,
  findDataKeys,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  SQL,
  sendFindData,
} from '../test/find-data';
import { answerHosts, hostIn, modelText, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import { tokenColor } from '../test/token-color';
import { USE_DATA_COPY } from './assistant-copy';
import { DataPlanCard } from './DataPlanCard';
import { openDataNetwork as network } from './find-data-panel.test-support';
import { OPENROUTER_CALLBACK_KEY, OPENROUTER_SESSION_KEY } from './keys/openrouter-names';
import { forgetKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

beforeEach(async () => {
  await forgetKey('openrouter');
  onTestFinished(() => forgetKey('openrouter'));
});

it('stops the data run inside its panel and disables Retry in a viewer', async () => {
  await findDataKeys();
  const content = 'The data plan is ready.';
  const sql = "SELECT State, Rent FROM rents WHERE date >= '2019-01-01' AND date <= '2021-12-31'";
  const input = { sql, params: [], description: 'Checking rents.' };
  const delta = {
    content,
    tool_calls: [
      {
        id: 'preview',
        type: 'function',
        function: { name: 'preview_query', arguments: JSON.stringify(input) },
      },
    ],
  };
  stubFindDataModel([
    () =>
      sseResponse(
        [
          `data: ${JSON.stringify({ choices: [{ delta, finish_reason: 'tool_calls' }] })}\n\n`,
          'data: [DONE]\n\n',
        ],
        200,
      ),
  ]);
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
  const reply = panel.getByRole('article', { name: 'Assistant reply' });
  await expect.element(reply).toHaveTextContent(content);
  await panel.getByRole('button', { name: 'Show query', exact: true }).click();
  await expect
    .element(panel.getByRole('region', { name: 'Query', exact: true }))
    .toHaveTextContent(sql);
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await panel.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('Stopped searching for data.Retry');
  expect(signal?.aborted).toBe(true);
  await expect.element(reply).not.toBeInTheDocument();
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

it('cannot approve nine rows when the service claims to have supplied 999', async () => {
  await findDataKeys();
  const reply = 'Please check the number of rows.';
  stubFindDataModel([proposalAnswers()[1], () => modelText(reply)]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: 999 }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByText(reply)).toBeVisible();
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).not.toBeInTheDocument();
});

it('the plan counts returned rows without a declared total and formats inferred numeric fields', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, types: ['VARCHAR', 'INT'] }),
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
  const userQuestions: unknown[] = [];
  const exchange = Promise.withResolvers<Response>();
  const exchanging = Promise.withResolvers<void>();
  answerHosts(hostIn('openrouter.ai'), async (request) => {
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
    throw new Error(`Unexpected provider request ${request.url}`);
  });
  onTestFinished(() => {
    sessionStorage.clear();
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
    expect(userQuestions).toEqual([[{ role: 'user', content: `${QUESTION}\n\n${CHOSEN_RENTS}` }]]);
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
      .element(panel.getByText('This chart is waiting for data.', { exact: true }))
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

it('a no-match reply keeps OpenData connected and continues with a rephrased question', async () => {
  await findDataKeys();
  const reply = 'No city-level data fits. Ask about states instead.';
  const rephrase = 'Compare rents across states since 2015';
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
  await expect
    .element(panel.getByRole('textbox', { name: 'Describe what you want to show', exact: true }))
    .not.toBeInTheDocument();
  const input = panel.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(input).toBeEnabled();
  await expect
    .poll(() =>
      panel
        .getByRole('button', { name: /^(Send|Ask differently)$/ })
        .elements()
        .map((button) => button.getAttribute('aria-label') ?? button.textContent),
    )
    .toEqual(['Ask differently', 'Send']);
  await expect
    .poll(
      () =>
        getComputedStyle(
          panel.getByRole('button', { name: 'Ask differently', exact: true }).element(),
        ).backgroundColor,
    )
    .not.toBe(tokenColor('accent'));
  await input.fill(rephrase);
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  expect(model.bodies[1].messages).toEqual([
    ...model.bodies[0].messages,
    { role: 'assistant', content: reply },
    { role: 'user', content: rephrase },
  ]);
  await expect.element(panel.getByText(reply, { exact: true })).not.toBeInTheDocument();
});

it('a partial preview labels completeness separately from chart fit', async () => {
  onTestFinished(cleanup);
  const proposed = { ...proposedData(), result: { ...RESULT, truncated: true } };
  const screen = await render(
    <DataPlanCard proposed={proposed} outline={outlineQuery(SQL)} busy={false}>
      <p>Fits the current chart.</p>
    </DataPlanCard>,
  );
  await expect.element(screen.getByText('Partial result', { exact: true })).toBeVisible();
  await expect.element(screen.getByText('Fits the current chart.', { exact: true })).toBeVisible();
});

it('finishes a markup-only data reply without a proposal or another model turn', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText('</｜DSML｜invoke>\n</invoke>\n</parameter>')]);
  network();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('button', { name: 'Ask differently' })).toBeEnabled();
  expect(panel.getByRole('article', { name: 'Assistant reply' }).elements()).toEqual([]);
  expect(panel.getByRole('region', { name: 'Data plan' }).elements()).toEqual([]);
  expect(model.bodies).toHaveLength(1);
});
