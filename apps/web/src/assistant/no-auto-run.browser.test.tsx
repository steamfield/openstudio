/** Pins author-controlled spending and provider-specific model choices through the browser. */
import { CANDIDATES_PROMPT, FIND_DATA_PROMPT, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import { parseProject } from '@openstudio/core/project';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { App } from '../app/App';
import { parseAppRoute } from '../app/routes';
import { FIND_DATA_RESUME_KEY } from '../opendata/request';
import { openStore } from '../store/open-store';
import { forgetProvider, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
  buildFindDataChart,
  DATASET,
  FIND_REQUEST,
  findDataKeys,
  MODEL_BASE,
  type ModelBody,
  modelText,
  OD_KEY,
  proposalAnswers,
  QUESTION,
  RESULT,
  renderFindDataSession,
  sendFindData,
  stubFindDataModel,
} from '../test/find-data';
import { findDataScenario } from '../test/one-composer';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import {
  connectedResponse,
  fakeOpenDataPopup,
  savedOpenDataReturn,
} from '../test/opendata-connect';
import { renderStudio } from '../test/studio';
import { tokenColor } from '../test/token-color';
import { OPENDATA_KEY_COPY } from './assistant-copy';
import { buildTurnMessage } from './assistant-preview';
import { OPENROUTER_CALLBACK_KEY, OPENROUTER_SESSION_KEY } from './keys/openrouter-names';
import { forgetKey, keepKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
const CHOICE_KEY = 'openstudio.assistant.modelChoice';
const CHOICE = 'shared/model';
const LABEL = 'Shared model';

function network() {
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
    '/v1/auth/app-keys': connectedResponse,
  });
}

function listedNetwork() {
  const original = globalThis.fetch;
  const bodies: unknown[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (
      !['openrouter.ai', 'api.anthropic.com', 'generativelanguage.googleapis.com'].includes(
        new URL(request.url).hostname,
      )
    )
      return original(input, init);
    if (request.url.endsWith('/auth/keys')) return Response.json({ key: 'model-key' });
    if (request.method === 'GET') {
      if (request.url.includes('generativelanguage'))
        return Response.json({
          models: [
            {
              name: 'models/gemini-3.8-flash',
              displayName: 'Gemini Flash',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        });
      if (request.url.includes('anthropic'))
        return Response.json({
          data: [{ id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet' }],
          has_more: false,
        });
      return Response.json({
        data: [
          { id: CHOICE, name: LABEL, supported_parameters: ['tools'] },
          { id: 'other/model', name: 'Other model', supported_parameters: ['tools'] },
        ],
      });
    }
    bodies.push(await request.json());
    return modelText('Ready.');
  });
  onTestFinished(async () => {
    for (const provider of ['openrouter', 'anthropic', 'gemini'] as const)
      await forgetKey(provider);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  return { bodies };
}

type Studio = Awaited<ReturnType<typeof buildFindDataChart>>;
async function waiting(studio: Studio, model: { bodies: unknown[] }, selected = 'test-model') {
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(QUESTION);
  await expect.element(request).toBeEnabled();
  await expect.element(request).toHaveFocus();
  await expect
    .element(composer.getByText(`Dataset: ${DATASET.name}`, { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(composer.getByRole('button', { name: `Model: ${selected}`, exact: true }))
    .toHaveTextContent(selected);
  expect(model.bodies).toEqual([]);
  return composer;
}

async function pasteProvider(studio: Studio, provider = 'OpenRouter') {
  await studio.getByRole('button', { name: 'Paste a key', exact: true }).click();
  if (provider !== 'OpenRouter') {
    await studio.getByRole('button', { name: /Provider$/ }).click();
    await studio.getByRole('option', { name: provider, exact: true }).click();
  }
  await studio.getByLabelText(`${provider} key`, { exact: true }).fill('model-key');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
}

it('connects both services from a dataset and waits with the question focused in one canvas composer', async () => {
  await findDataKeys({ openData: false, model: false });
  const model = stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  await studio.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await studio.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await studio.getByRole('button', { name: 'Use this key', exact: true }).click();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Base URL', exact: true }).fill(MODEL_BASE);
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const composer = await waiting(studio, model);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .toBeVisible();
  expect(getComputedStyle(composer.element()).backgroundColor).toBe(
    getComputedStyle(panel.element()).backgroundColor,
  );
});

it('already connected services wait and Send carries the edited question with the full find-data prompt', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText('No matching data.')]);
  network();
  const studio = await buildFindDataChart();
  const composer = await waiting(studio, model);
  await composer
    .getByRole('textbox', { name: 'Request', exact: true })
    .fill('Compare rents in 2025');
  await composer.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent('No matching data.');
  expect(model.bodies.map(({ messages }) => messages)).toEqual([
    [
      { role: 'system', content: FIND_DATA_PROMPT },
      {
        role: 'user',
        content: `Compare rents in 2025\n\nChosen dataset: ${DATASET.ref}\n${DATASET.name}`,
      },
    ],
  ]);
});

it.each([
  'popup',
  'same-tab',
  'disconnect',
] as const)('OpenData %s returns to the waiting composer without spending', async (path) => {
  await findDataKeys({ openData: path === 'disconnect' });
  const model = stubFindDataModel([]);
  network();
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  if (path === 'disconnect') {
    await waiting(studio, model);
    await studio.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
    await studio.getByRole('button', { name: 'Disconnect OpenData', exact: true }).click();
    await expect
      .element(studio.getByRole('button', { name: 'Connect OpenData', exact: true }))
      .toBeVisible();
  }
  if (path === 'same-tab') {
    const route = parseAppRoute(location.hash);
    if (route.name !== 'chart') throw new Error('Expected chart');
    await studio.rerender(<p>Left for OpenData</p>);
    // The app unmounts only once this placeholder commits, so the next render mounts afresh.
    await expect.element(studio.getByText('Left for OpenData', { exact: true })).toBeVisible();
    savedOpenDataReturn(route.id);
    await studio.rerender(<App />);
  } else {
    await studio.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
    await popup.reply();
  }
  await waiting(studio, model);
});

it.each([
  'OpenRouter',
  'Anthropic',
  'Google Gemini',
  'sign-in',
] as const)('first %s connection chooses no model and blocks both actions and Enter', async (provider) => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  if (provider === 'sign-in') {
    const address = Promise.withResolvers<string>();
    vi.stubGlobal('open', () => ({
      closed: false,
      close() {},
      location: {
        set href(value: string) {
          address.resolve(value);
        },
      },
    }));
    await studio.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
    const state = new URL(await address.promise).searchParams.get('state');
    const channel = new BroadcastChannel(`openstudio-openrouter-${state}`);
    channel.postMessage({ code: 'returned-code', state });
    channel.close();
  } else await pasteProvider(studio, provider);
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('button', { name: 'Model: Choose a model', exact: true }))
    .toHaveTextContent('Choose a model');
  expect(
    getComputedStyle(
      composer.getByRole('button', { name: 'Model: Choose a model', exact: true }).element(),
    ).color,
  ).toBe(tokenColor('accent'));
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill(QUESTION);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(request).toHaveValue(QUESTION);
  await expect.element(request).toHaveAccessibleDescription('Choose a model to send');
  for (const action of ['Send', 'Suggest charts']) {
    const button = composer.getByRole('button', { name: action, exact: true });
    await expect.element(button).toBeDisabled();
    await expect.element(button).toHaveAccessibleDescription('Choose a model to send');
  }
  expect(model.bodies).toEqual([]);
});

it('choosing a model preserves the question, waits, remembers it across forget and restores it', async () => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  network();
  const studio = await buildFindDataChart();
  await pasteProvider(studio);
  await waiting(studio, model, 'Choose a model');
  const draft = studio.getByRole('textbox', { name: 'Request', exact: true });
  await draft.fill('Only rents in 2025');
  const steps = studio.getByRole('region', { name: 'Find data steps' });
  await expect
    .poll(() =>
      steps
        .getByRole('listitem')
        .elements()
        .map((step) => step.textContent?.replace(/\s+/g, ' ').trim()),
    )
    .toEqual([
      'OpenData, done, ConnectedDisconnect',
      '2Model, current step, OpenRouter connectedChoose the model that will write the query. You can change it later from the composer.Choose a model Other modelShared model',
    ]);
  await expect
    .element(studio.getByRole('region', { name: 'Data request' }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  await steps.getByRole('button', { name: 'Model', exact: true }).click();
  await studio.getByRole('listbox').getByRole('option', { name: LABEL, exact: true }).click();
  await expect.element(draft).toHaveValue('Only rents in 2025');
  await expect.element(draft).toHaveFocus();
  await expect
    .element(studio.getByRole('button', { name: `Model: ${LABEL}`, exact: true }))
    .toHaveTextContent(LABEL);
  await expect.element(steps).not.toBeInTheDocument();
  await expect
    .element(studio.getByText('OpenData and OpenRouter connected', { exact: true }))
    .toBeVisible();
  expect(model.bodies).toEqual([]);
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
  expect(JSON.parse(localStorage.getItem(CHOICE_KEY) ?? '{}')).toEqual({ openrouter: CHOICE });
  await forgetProvider(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Paste a key', exact: true }))
    .toBeVisible();
  expect(model.bodies).toEqual([]);
  await pasteProvider(studio);
  await waiting(studio, model, LABEL);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  await forgetProvider(studio);
  await keepKey('openrouter', 'model-key', { remember: false });
  await studio.rerender(<p>Reloading</p>);
  // The app unmounts only once this placeholder commits, so the next render mounts afresh.
  await expect.element(studio.getByText('Reloading', { exact: true })).toBeVisible();
  history.replaceState({ findData: FIND_REQUEST }, '', location.href);
  await studio.rerender(<App />);
  await waiting(studio, model, LABEL);
  await forgetProvider(studio);
});

it.each([
  '{',
  'null',
  '[]',
  '42',
  '{"openrouter":42}',
  '{"openrouter":"gone/model"}',
])('ignores invalid or unavailable stored choice %s', async (stored) => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  const studio = await renderStudio({ hash: '#/data' });
  localStorage.setItem(CHOICE_KEY, stored);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await pasteProvider(studio);
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('');
  const picker = composer.getByRole('button', { name: /^Model:/ });
  await expect.element(picker).toBeVisible();
  expect(picker.element().textContent).toBe('Choose a model');
  expect(model.bodies).toEqual([]);
});

it('never applies another provider’s stored choice even when the model id is listed', async () => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  const studio = await renderStudio({ hash: '#/data' });
  localStorage.setItem(CHOICE_KEY, JSON.stringify({ anthropic: CHOICE }));
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await pasteProvider(studio);
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('');
  const picker = composer.getByRole('button', { name: /^Model:/ });
  await expect.element(picker).toBeVisible();
  expect(picker.element().textContent).toBe('Choose a model');
  expect(model.bodies).toEqual([]);
});

it.each([
  'read',
  'write',
] as const)('refused localStorage %s leaves the composer usable without logging an error', async (failure) => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  const studio = await renderStudio({ hash: '#/data' });
  const log = vi.spyOn(console, 'error');
  const getItem = Storage.prototype.getItem;
  const setItem = Storage.prototype.setItem;
  const storage =
    failure === 'read'
      ? vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (
          this: Storage,
          key: string,
        ) {
          if (this === localStorage && key === CHOICE_KEY)
            throw new DOMException('Storage refused', 'SecurityError');
          return getItem.call(this, key);
        })
      : vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
          this: Storage,
          key: string,
          value: string,
        ) {
          if (this === localStorage && key === CHOICE_KEY)
            throw new DOMException('Storage refused', 'SecurityError');
          return setItem.call(this, key, value);
        });
  onTestFinished(() => storage.mockRestore());
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await pasteProvider(studio);
  const trigger = studio.getByRole('button', { name: 'Model: Choose a model', exact: true });
  await expect.element(trigger).toHaveTextContent('Choose a model');
  await trigger.click();
  await studio.getByRole('listbox').getByRole('option', { name: LABEL, exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: `Model: ${LABEL}`, exact: true }))
    .toHaveTextContent(LABEL);
  expect(model.bodies).toEqual([]);
  expect(log.mock.calls).toEqual([]);
  await forgetProvider(studio);
});

it('same-tab OpenRouter return waits with the original question and no selected model', async () => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  network();
  const studio = await buildFindDataChart();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  await studio.rerender(<p>Left for OpenRouter</p>);
  // The app unmounts only once this placeholder commits, so the next render mounts afresh.
  await expect.element(studio.getByText('Left for OpenRouter', { exact: true })).toBeVisible();
  sessionStorage.setItem(
    FIND_DATA_RESUME_KEY,
    JSON.stringify({ chartId: route.id, request: FIND_REQUEST }),
  );
  sessionStorage.setItem(
    OPENROUTER_SESSION_KEY,
    JSON.stringify({ verifier: 'v'.repeat(43), state: 'state', returnTo: location.href }),
  );
  sessionStorage.setItem(OPENROUTER_CALLBACK_KEY, JSON.stringify({ code: 'code', state: 'state' }));
  await studio.rerender(<App />);
  await waiting(studio, model, 'Choose a model');
});

it('ownership handback and invalid sends leave the pending question waiting', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  const studio = await renderFindDataSession({ flagged: false });
  studio.read().session.sendFindData(QUESTION);
  studio.read().session.findData(FIND_REQUEST);
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  studio.read().session.sendFindData('');
  studio.read().session.sendFindData(' \n ');
  await holdChartLock(studio.id, true);
  await expect.poll(() => studio.read().view.readOnly).toBe(true);
  studio.read().session.sendFindData(QUESTION);
  await studio.read().editor.takeOver();
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toBeEnabled();
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  expect(model.bodies).toEqual([]);
});

it('an auth failure reconnects without refilling or resending the composer', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    () => Response.json({ error: { message: 'Key expired' } }, { status: 401 }),
  ]);
  network();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Use an endpoint', exact: true }))
    .toBeVisible();
  const sent = structuredClone(model.bodies);
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('');
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Base URL', exact: true }).fill(MODEL_BASE);
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('');
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  expect(model.bodies).toEqual(sent);
});

it('session Send and all spending entry points refuse an empty model choice', async () => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  const studio = await renderFindDataSession();
  await studio
    .read()
    .session.connect({ provider: 'openrouter', key: 'model-key', remember: false });
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  await expect
    .element(composer.getByRole('button', { name: 'Model: Choose a model', exact: true }))
    .toHaveTextContent('Choose a model');
  studio.read().session.send(QUESTION);
  studio.read().session.suggestCharts(QUESTION);
  studio.read().session.sendFindData(QUESTION);
  studio.read().session.retryFindData();
  studio.read().session.retry('missing-reply', { undo: true });
  studio.read().session.applySuggestion('A title');
  studio.read().session.reviseProposal('Only 2025');
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  await expect.poll(() => studio.read().view.running).toBe(false);
  expect(model.bodies).toEqual([]);
  expect(studio.read().editor.commandDeps.getState().history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
  await studio.read().session.forget();
});

it('Use this data clears and focuses the composer without running suggestions until their button is pressed', async () => {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), () => modelText('Choose a chart.')]);
  network();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Use this data', exact: true }))
    .toBeEnabled();
  const sent = structuredClone(model.bodies);
  await studio.getByRole('button', { name: 'Use this data', exact: true }).click();
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('');
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveFocus();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('group', { name: 'Suggested charts', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(composer.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  expect(model.bodies).toEqual(sent);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  const { store } = await openStore();
  await expect
    .poll(async () => {
      const saved = await store.get(route.id);
      return saved
        ? parseProject(saved.body).source.map(({ State, Rent }) => [State, Rent])
        : undefined;
    })
    .toEqual(RESULT.rows);
  const chart = await store.get(route.id);
  if (!chart) throw new Error('Expected stored chart');
  const project = parseProject(chart.body);
  await expect
    .element(composer.getByRole('button', { name: 'What is sent: no rows', exact: true }))
    .toBeVisible();
  await panel
    .getByRole('region', { name: 'Next step', exact: true })
    .getByRole('button', { name: 'Suggest charts', exact: true })
    .click();
  await expect
    .poll(() => model.bodies.map(({ messages }) => messages))
    .toEqual([
      ...sent.map(({ messages }) => messages),
      [
        { role: 'system', content: `${SYSTEM_PROMPT}\n\n${CANDIDATES_PROMPT}` },
        {
          role: 'user',
          content: buildTurnMessage(
            project,
            false,
            'Suggest charts that show what this data says, each with a title and description.',
          ).text,
        },
      ],
    ]);
});

it.each([
  'OpenData setup',
  'model setup',
  'waiting',
  'running',
  'plan',
  'reply',
  'error',
] as const)('the Data placeholder waits for its data during %s', async (state) => {
  const { studio, model } = await findDataScenario(state);
  const heading = studio
    .getByRole('region', { name: 'Data', exact: true })
    .getByRole('heading', { level: 2 });
  await expect.element(heading).toBeVisible();
  expect(heading.element().textContent).toBe(`Waiting for data from ${DATASET.name}`);
  if (state === 'waiting') {
    await expect
      .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
      .toHaveValue(QUESTION);
    expect(model.bodies).toEqual([]);
  }
  if (state === 'running') await studio.getByRole('button', { name: 'Stop', exact: true }).click();
});

it.each([
  'own',
  'another provider',
] as const)('restoring a kept key uses only its %s stored choice and waits', async (choice) => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  await keepKey('openrouter', 'model-key', { remember: false });
  localStorage.setItem(
    CHOICE_KEY,
    JSON.stringify({ [choice === 'own' ? 'openrouter' : 'anthropic']: CHOICE }),
  );
  const studio = await renderFindDataSession();
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  const picker = composer.getByRole('button', { name: /^Model:/ });
  await expect.element(picker).toBeVisible();
  expect(picker.element().textContent).toBe(choice === 'own' ? LABEL : 'Choose a model');
  expect(model.bodies).toEqual([]);
  await studio.read().session.forget();
});

it('reconnect keeps the usable plan and unsent draft in the same data conversation', async () => {
  await findDataKeys();
  const failure = Promise.withResolvers<Response>();
  const model = stubFindDataModel([
    ...proposalAnswers(),
    () => failure.promise,
    () => modelText('The earlier plan still fits.'),
  ]);
  network();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const use = panel.getByRole('button', { name: 'Use this data', exact: true });
  await expect.element(use).toBeEnabled();
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill('Only rents in 2025');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(use).toBeDisabled();
  await request.fill('Keep the comparison across states');
  failure.resolve(Response.json({ error: { message: 'Key expired' } }, { status: 401 }));
  await expect
    .element(panel.getByRole('button', { name: 'Use an endpoint', exact: true }))
    .toBeVisible();
  const sent: ModelBody[] = structuredClone(model.bodies);
  await expect.element(request).toHaveValue('Keep the comparison across states');
  await panel.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await panel.getByRole('textbox', { name: 'Base URL', exact: true }).fill(MODEL_BASE);
  await panel.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await panel.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect.element(use).toBeEnabled();
  await expect.element(panel.getByRole('region', { name: 'Data plan', exact: true })).toBeVisible();
  await expect.element(request).toHaveValue('Keep the comparison across states');
  expect(model.bodies).toEqual(sent);
  const previous = sent.at(-1);
  if (!previous) throw new Error('Expected the refused revision request.');
  expect(previous.messages.at(-1)).toEqual({ role: 'user', content: 'Only rents in 2025' });
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(panel.getByRole('article', { name: 'Assistant reply', exact: true }))
    .toHaveTextContent('The earlier plan still fits.');
  await expect.element(use).toBeEnabled();
  expect(model.bodies).toEqual([
    ...sent,
    {
      ...previous,
      messages: [
        ...previous.messages.slice(0, -1),
        { role: 'user', content: 'Keep the comparison across states' },
      ],
    },
  ]);
});

it('an unchosen model describes blocked actions to assistive technology but not viewers', async () => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await pasteProvider(studio);
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue('');
  await expect.element(request).toHaveAccessibleDescription('Choose a model to send');
  for (const name of ['Send', 'Suggest charts']) {
    await expect
      .element(composer.getByRole('button', { name, exact: true }))
      .toHaveAccessibleDescription('Choose a model to send');
  }
  expect(model.bodies).toEqual([]);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  await holdChartLock(route.id, true);
  await expect.element(request).toBeDisabled();
  await expect.element(request).toHaveAccessibleDescription('');
  await expect
    .element(composer.getByRole('button', { name: 'Send', exact: true }))
    .toHaveAccessibleDescription('');
  await expect
    .element(composer.getByRole('button', { name: 'Suggest charts', exact: true }))
    .not.toBeInTheDocument();
  expect(model.bodies).toEqual([]);
});

it('a kept endpoint without a model choice restores an explicit choice prompt', async () => {
  await findDataKeys({ model: false });
  const model = stubFindDataModel([]);
  await keepKey('custom', 'model-test-key', { remember: false, baseUrl: MODEL_BASE });
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Provider, key and cost', exact: true }))
    .toBeVisible();
  await forgetProvider(studio);
  localStorage.removeItem(CHOICE_KEY);
  await keepKey('custom', 'model-test-key', { remember: false, baseUrl: MODEL_BASE });
  await studio.rerender(<p>Reloading the kept endpoint</p>);
  // The app unmounts only once this placeholder commits, so the next render mounts afresh.
  await expect
    .element(studio.getByText('Reloading the kept endpoint', { exact: true }))
    .toBeVisible();
  await studio.rerender(<App />);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('');
  const trigger = composer.getByRole('button', { name: /^Model:/ });
  await expect.element(trigger).toBeVisible();
  expect(trigger.element().textContent).toBe('Choose a model');
  await expect.element(trigger).toHaveAccessibleName('Model: Choose a model');
  expect(getComputedStyle(trigger.element()).color).toBe(tokenColor('accent'));
  await expect.element(composer.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  expect(model.bodies).toEqual([]);
  await forgetProvider(studio);
});

it('a waiting request uses the default placeholder after its question is cleared', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  const composer = await waiting(studio, model);
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill('');
  await expect.element(request).toHaveValue('');
  expect(request.element().getAttribute('placeholder')).toBe('Describe the data you need');
  expect(model.bodies).toEqual([]);
});

it.each([
  'chosen',
  'unchosen',
] as const)('a waiting dataset describes the request with a %s model', async (choice) => {
  await findDataKeys({ model: choice === 'chosen' });
  const model = choice === 'chosen' ? stubFindDataModel([]) : listedNetwork();
  network();
  const studio = await buildFindDataChart();
  if (choice === 'unchosen') await pasteProvider(studio);
  const composer = await waiting(
    studio,
    model,
    choice === 'chosen' ? 'test-model' : 'Choose a model',
  );
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveAccessibleDescription(choice === 'unchosen' ? 'Choose a model to send' : '');
  expect(model.bodies).toEqual([]);
  await forgetProvider(studio);
});
