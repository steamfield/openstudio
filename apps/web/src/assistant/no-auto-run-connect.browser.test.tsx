/** Exercises connecting OpenData and a provider without spending: model choice, stored choice, storage failures and auth failures. */

import { FIND_DATA_PROMPT } from '@openstudio/assistant/loop';
import { parseProject } from '@openstudio/core/project';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { App } from '../app/App';
import { parseAppRoute } from '../app/routes';
import { CONNECT_RESUME } from '../opendata/connect-names';
import { FIND_DATA_RESUME_KEY } from '../opendata/request';
import { openStore } from '../store/open-store';
import { forgetProvider, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import {
  buildFindDataChart,
  CHOSEN_RENTS,
  DATASET,
  FIND_REQUEST,
  findDataKeys,
  OD_KEY,
  proposalAnswers,
  QUESTION,
  renderFindDataSession,
  sendFindData,
} from '../test/find-data';
import { MODEL_BASE, modelText, stubFindDataModel } from '../test/network/models';
import { fakeOpenDataPopup, savedOpenDataReturn } from '../test/opendata-connect';
import { renderStudio } from '../test/studio';
import { tokenColor } from '../test/token-color';
import { OPENDATA_KEY_COPY } from './assistant-copy';
import { OPENROUTER_CALLBACK_KEY, OPENROUTER_SESSION_KEY } from './keys/openrouter-names';
import { keepKey } from './keys/vault';
import {
  CHOICE,
  CHOICE_KEY,
  LABEL,
  listedNetwork,
  network,
  pasteProvider,
  waiting,
} from './no-auto-run.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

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
        content: `Compare rents in 2025\n\n${CHOSEN_RENTS}`,
      },
    ],
  ]);
});

it.each(['popup', 'same-tab', 'disconnect'] as const)(
  'OpenData %s returns to the waiting composer without spending',
  async (path) => {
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
  },
);

it.each(['OpenRouter', 'Google Gemini', 'sign-in'] as const)(
  'first %s connection chooses no model and blocks both actions and Enter',
  async (provider) => {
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
    for (const action of ['Send', 'Suggest from this request']) {
      const button = composer.getByRole('button', { name: action, exact: true });
      await expect.element(button).toBeDisabled();
      await expect.element(button).toHaveAccessibleDescription('Choose a model to send');
    }
    expect(model.bodies).toEqual([]);
  },
);

it('choosing a model preserves the edited question, waits, remembers it across forget and restores it', async () => {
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
  await waiting(studio, model, LABEL, 'Only rents in 2025');
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  await forgetProvider(studio);
  await keepKey('openrouter', 'model-key', { remember: false });
  await studio.rerender(<p>Reloading</p>);
  // The app unmounts only once this placeholder commits, so the next render mounts afresh.
  await expect.element(studio.getByText('Reloading', { exact: true })).toBeVisible();
  await studio.rerender(<App />);
  await studio.getByRole('button', { name: 'Resume search', exact: true }).click();
  await waiting(studio, model, LABEL, 'Only rents in 2025');
  await forgetProvider(studio);
});

it('ignores a stored choice the provider no longer lists', async () => {
  await findDataKeys({ model: false });
  const model = listedNetwork();
  const studio = await renderStudio({ hash: '#/data' });
  localStorage.setItem(CHOICE_KEY, JSON.stringify({ openrouter: 'gone/model' }));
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

it.each(['read', 'write'] as const)(
  'refused localStorage %s leaves the composer usable without logging an error',
  async (failure) => {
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
  },
);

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

it('an auth failure reconnects with the original question and waits for Send', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    () => Response.json({ error: { message: 'Key expired' } }, { status: 401 }),
    () => modelText('No matching data.'),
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
    .toHaveValue(QUESTION);
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  expect(model.bodies).toEqual(sent);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByText('No matching data.', { exact: true })).toBeVisible();
  expect(model.bodies.map((body) => body.messages)).toEqual([sent[0].messages, sent[0].messages]);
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

it('a same-tab OpenData return restores a revision on a populated chart without resending', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  network();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await studio.getByRole('button', { name: 'Use this data' }).click();
  await expect.element(studio.getByRole('region', { name: 'Next step' })).toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  const { store } = await openStore();
  await expect
    .poll(async () => {
      const chart = await store.get(route.id);
      return chart && parseProject(chart.body).dataOrigin?.datasets;
    })
    .toEqual([DATASET.ref]);
  const sent = structuredClone(model.bodies);
  await studio.rerender(<p>Left for OpenData</p>);
  await expect.element(studio.getByText('Left for OpenData', { exact: true })).toBeVisible();
  savedOpenDataReturn(route.id);
  const question = 'Get another year of rent data';
  sessionStorage.setItem(
    CONNECT_RESUME,
    JSON.stringify({
      surface: 'chart',
      chartId: route.id,
      request: { ...FIND_REQUEST, revision: true, question },
    }),
  );
  await studio.rerender(<App />);
  await expect.element(studio.getByRole('button', { name: 'Back to chat' })).toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(question);
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
  await expect
    .element(
      studio.getByRole('grid', { name: 'Data editor' }).getByText('Illinois', { exact: true }),
    )
    .toBeVisible();
  expect(model.bodies).toEqual(sent);
});
