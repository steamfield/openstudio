/** Setup, compact readiness and author-controlled data requests through the real app. */
import { beforeAll, expect, it } from 'vitest';
import { App } from '../app/App';
import { forgetProvider, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import {
  buildFindDataChart,
  FIND_REQUEST,
  findDataKeys,
  MODEL_BASE,
  modelText,
  OD_KEY,
  QUESTION,
  stubFindDataModel,
} from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { renderStudio } from '../test/studio';
import { findDataPrivacyCopy } from './assistant-copy';
import { DESCRIBE_DATA_COPY } from './DescribeData';
import { keepKey, keepOpenDataKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
const columns = [
  { name: 'Year', type: 'integer' },
  { name: 'State', type: 'varchar' },
  { name: 'Rent', type: 'double' },
  { name: 'Bedrooms', type: 'integer' },
  { name: 'County', type: 'text' },
];
function network() {
  return stubOpenData({
    '/v1/discover/batch': () =>
      discoverResponse([
        {
          ...FAIR_MARKET_RENTS,
          temporal_granularity: 'annual',
          geographic_scope: 'State',
          columns,
        },
      ]),
  });
}
it('announces the whole setup sequence and keeps the completed OpenData action on its row', async () => {
  await findDataKeys({ openData: false, model: false });
  stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  const steps = studio.getByRole('region', { name: 'Find data steps' });
  await expect.element(steps).toBeVisible();
  expect(
    steps
      .getByRole('heading')
      .elements()
      .map((heading) => heading.textContent),
  ).toEqual(['OpenData, current step, ', 'Model, not started, ']);
  await expect
    .element(steps)
    .toHaveTextContent(
      '1OpenData, current step, A free OpenData account finds and queries public datasets.Connect OpenDataPaste a key insteadPaste an OpenData keyOpenData keyGet a keyRemember on this deviceOff, the key is gone when this tab closes. On, it stays in this browser, encrypted, until you forget it.Use this key2Model, not started,',
    );
  await expect
    .element(steps.getByRole('link', { name: /Sign up for OpenData/ }))
    .not.toBeInTheDocument();
  await steps.getByRole('button', { name: 'Paste a key instead' }).click();
  await steps.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await steps.getByRole('button', { name: 'Use this key' }).click();
  await expect
    .element(steps.getByRole('heading', { name: 'OpenData , done,', exact: true }))
    .toBeVisible();
  await expect
    .element(steps.getByRole('listitem').first())
    .toHaveTextContent('OpenData, done, ConnectedDisconnect');
  await expect
    .element(steps.getByRole('listitem').nth(1))
    .toHaveTextContent(
      '2Model, current step, Spend limitUSDKey expiresIn 30 days In 1 daysIn 7 daysIn 30 daysIn 90 daysIn 180 daysIn 365 daysSign in with OpenRouterOpenRouter opens in a new window and makes a key with this limit and expiry. You can change both there.Remember on this deviceOff, the key is gone when this tab closes. On, it stays in this browser, encrypted, until you forget it.Already have an OpenRouter, OpenAI, Anthropic or Gemini key, or a model running on this computer?Paste a keyUse an endpoint',
    );
  await expect
    .element(steps.getByRole('button', { name: 'Disconnect', exact: true }))
    .toBeEnabled();
});
it('replaces setup with a control-height ready line and disconnects from the header without losing the request', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const ready = panel
    .getByRole('status')
    .filter({ hasText: 'OpenData and Custom endpoint connected' });
  await expect.element(ready).toHaveTextContent('OpenData and Custom endpoint connected');
  expect(ready.element().getBoundingClientRect().height).toBeLessThanOrEqual(28);
  await expect
    .element(panel.getByRole('region', { name: 'Find data steps' }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('button', { name: 'Disconnect', exact: true }))
    .not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await studio.getByRole('button', { name: 'Disconnect OpenData', exact: true }).click();
  await expect.element(panel.getByRole('button', { name: 'Connect OpenData' })).toBeVisible();
  await panel.getByRole('button', { name: 'Paste a key instead' }).click();
  await panel.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await expect
    .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
});
it('teaches the table request and fills and focuses an example without sending it', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  const describe = studio.getByRole('region', { name: 'Describe the data', exact: true });
  await expect
    .element(describe.getByRole('heading'))
    .toHaveTextContent('Describe the data you need');
  await expect.element(describe.getByText(DESCRIBE_DATA_COPY, { exact: true })).toBeVisible();
  await expect.element(describe.getByText(FAIR_MARKET_RENTS.name, { exact: true })).toBeVisible();
  await expect
    .element(
      describe.getByText(
        'U.S. Department of Housing and Urban Development · 2005–2025 · annual · State · 203,795 rows',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(describe.getByText('+1 more', { exact: true })).toBeVisible();
  await expect
    .element(describe.getByText(findDataPrivacyCopy('Custom endpoint'), { exact: true }))
    .toBeVisible();
  const composer = studio.getByRole('region', { name: 'Assistant request' });
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(QUESTION);
  await expect.element(request).toHaveAttribute('placeholder', 'Describe the data you need');
  await expect
    .element(composer.getByText(`Dataset: ${FAIR_MARKET_RENTS.name}`, { exact: true }))
    .not.toBeInTheDocument();
  const example = 'Rent by State in 2025';
  await describe.getByRole('button', { name: example, exact: true }).click();
  await expect.element(request).toHaveValue(example);
  await expect.element(request).toHaveFocus();
  expect(model.bodies).toEqual([]);
});
it('offers a different question or dataset after a text-only reply and retains the last request', async () => {
  await findDataKeys();
  stubFindDataModel([
    () =>
      modelText(
        'A map needs geography. This dataset has Rent and Year. Try a rent table over time.',
      ),
    () => modelText('This data still has no geography.'),
  ]);
  network();
  const studio = await buildFindDataChart();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  const question = 'Map rent & prices?';
  await request.fill(question);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(
      'A map needs geography. This dataset has Rent and Year. Try a rent table over time.',
    );
  await expect.element(studio.getByRole('region', { name: 'Describe the data' })).toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'Find other data' }))
    .toHaveAttribute('href', `#/new/find?q=${encodeURIComponent(question)}`);
  await expect
    .element(studio.getByRole('button', { name: 'Retry', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Ask differently', exact: true }).click();
  await expect.element(request).toHaveValue(question);
  await expect.element(request).toHaveFocus();
  const revision = 'Then show city rent on a map';
  await request.fill(revision);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent('This data still has no geography.');
  await studio.getByRole('button', { name: 'Ask differently', exact: true }).click();
  await expect.element(request).toHaveValue(revision);
});
it('renders sparse metadata without empty separators or examples and keeps an empty question disabled', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  stubOpenData({
    '/v1/discover/batch': () =>
      discoverResponse([
        { provider: 'hud', slug: 'fair-market-rents', name: FAIR_MARKET_RENTS.name },
      ]),
  });
  const studio = await buildFindDataChart();
  const state = history.state;
  await studio.rerender(<p>Reopening the pending chart</p>);
  history.replaceState(
    {
      ...state,
      findData: {
        ...FIND_REQUEST,
        summary: {
          ...FIND_REQUEST.summary,
          provider: 'hud',
          agency: undefined,
          rows: undefined,
          period: undefined,
          periodYears: undefined,
        },
        question: '',
      },
    },
    '',
    location.href,
  );
  await studio.rerender(<App />);
  const describe = studio.getByRole('region', { name: 'Describe the data' });
  await expect.element(describe.getByText('hud', { exact: true })).toBeVisible();
  await expect
    .element(describe.getByText('Try one of these', { exact: true }))
    .not.toBeInTheDocument();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue('');
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  expect(model.bodies).toEqual([]);
});
it('keeps long dataset names and account emails within the minimum panel width', async () => {
  await findDataKeys({ model: false });
  const email = `${'long-account-name'.repeat(12)}@example.com`;
  await keepOpenDataKey(OD_KEY, { remember: false, email });
  stubFindDataModel([]);
  const name = 'Public dataset with a long name '.repeat(12);
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([{ ...FAIR_MARKET_RENTS, name }]) });
  const studio = await renderStudio({ hash: '#/new/find' });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  const edge = studio.getByRole('separator', { name: 'Resize assistant' });
  await expect.element(edge).toBeVisible();
  await edge.element().focus();
  await studio.userEvent.keyboard('{Home}');
  await expect.element(edge).toHaveAttribute('aria-valuenow', '280');
  const steps = studio.getByRole('region', { name: 'Find data steps' });
  const status = steps.getByText(`Connected as ${email}`, { exact: true });
  await expect.element(status).toHaveAttribute('title', `Connected as ${email}`);
  expect(status.element().scrollWidth).toBeGreaterThan(status.element().clientWidth);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  expect(panel.element().scrollWidth).toBe(panel.element().clientWidth);
  await panel.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  expect(
    getComputedStyle(
      panel
        .getByRole('heading', { name: 'Use an OpenAI-compatible endpoint', exact: true })
        .element(),
    ).font,
  ).toBe(
    getComputedStyle(
      panel.getByRole('heading', { name: 'Model , current step,', exact: true }).element(),
    ).font,
  );
  await panel.getByRole('textbox', { name: 'Base URL', exact: true }).fill(MODEL_BASE);
  await panel.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await panel.getByRole('button', { name: 'Connect', exact: true }).click();
  const title = panel
    .getByRole('region', { name: 'Describe the data' })
    .getByText(name.trim(), { exact: true });
  await expect.element(title).toHaveAttribute('title', name);
  expect(title.element().scrollWidth).toBeGreaterThan(title.element().clientWidth);
  expect(panel.element().scrollWidth).toBe(panel.element().clientWidth);
});
it('offers real-column examples with an empty question and omits measure requests for text-only data', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  await studio.rerender(<p>Reopening the pending chart</p>);
  const summary = {
    ...FIND_REQUEST.summary,
    columns: columns.map((column) => ({ ...column, sampleValues: [] })),
    periodYears: undefined,
    geographicScope: undefined,
    temporalGranularity: undefined,
  };
  history.replaceState({ findData: { ...FIND_REQUEST, summary, question: '' } }, '', location.href);
  await studio.rerender(<App />);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue('');
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  await studio.getByRole('button', { name: 'Rent by State', exact: true }).click();
  await expect.element(request).toHaveValue('Rent by State');
  await expect.element(request).toHaveFocus();
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
  expect(model.bodies).toEqual([]);
  await studio.rerender(<p>Reopening with text columns</p>);
  history.replaceState(
    {
      findData: {
        ...FIND_REQUEST,
        summary: { ...summary, columns: [{ name: 'State', type: 'text', sampleValues: [] }] },
      },
    },
    '',
    location.href,
  );
  await studio.rerender(<App />);
  const describe = studio.getByRole('region', { name: 'Describe the data' });
  await expect.element(describe.getByText('State', { exact: true })).toBeVisible();
  await expect
    .element(describe.getByText('Try one of these', { exact: true }))
    .not.toBeInTheDocument();
});
it('waits for an endpoint model choice in the setup step and shares it with the composer', async () => {
  await findDataKeys({ openData: false, model: false });
  await keepKey('custom', 'model-test-key', { remember: false, baseUrl: MODEL_BASE });
  localStorage.removeItem('openstudio.assistant.modelChoice');
  const model = stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  await forgetProvider(studio);
  await keepKey('custom', 'model-test-key', { remember: false, baseUrl: MODEL_BASE });
  localStorage.removeItem('openstudio.assistant.modelChoice');
  await studio.rerender(<p>Reopening the endpoint without a choice</p>);
  history.replaceState({ findData: FIND_REQUEST }, '', location.href);
  await studio.rerender(<App />);
  const steps = studio.getByRole('region', { name: 'Find data steps' });
  await expect
    .element(steps.getByRole('listitem').nth(1))
    .toHaveTextContent('2Model, not started,');
  await steps.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await steps.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await steps.getByRole('button', { name: 'Use this key', exact: true }).click();
  await expect.element(steps.getByText('Custom endpoint connected', { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  await steps.getByRole('button', { name: 'Model: Choose a model', exact: true }).click();
  const picker = studio.getByRole('dialog', { name: 'Model', exact: true });
  await expect.element(picker.getByRole('textbox', { name: 'Model', exact: true })).toHaveValue('');
  await picker.getByRole('textbox', { name: 'Model', exact: true }).fill('my-model');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(steps).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Assistant request' })
        .getByRole('button', { name: 'Model: my-model', exact: true }),
    )
    .toHaveTextContent('my-model');
  await expect.element(studio.getByRole('region', { name: 'Describe the data' })).toBeVisible();
  expect(model.bodies).toEqual([]);
});
