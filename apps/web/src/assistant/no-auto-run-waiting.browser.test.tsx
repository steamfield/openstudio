/** Exercises the waiting composer after Use this data: Send, reconnect, ownership handback and what assistive technology hears. */

import { QUICK_PROMPT } from '@openstudio/assistant/loop';
import { parseProject } from '@openstudio/core/project';
import { beforeAll, expect, it } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { forgetProvider, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
  buildFindDataChart,
  DATASET,
  FIND_REQUEST,
  findDataKeys,
  proposalAnswers,
  QUESTION,
  RESULT,
  renderFindDataSession,
  sendFindData,
} from '../test/find-data';
import { MODEL_BASE, type ModelBody, modelText, stubFindDataModel } from '../test/network/models';
import { findDataScenario } from '../test/one-composer';
import { renderStudio } from '../test/studio';
import { buildTurnMessage } from './assistant-preview';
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

it('Use this data keeps the question to edit without running suggestions until their button is pressed', async () => {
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
    .toHaveValue(QUESTION);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('heading', { name: 'Data replaced', exact: true }))
    .toHaveFocus();
  await expect
    .element(panel.getByRole('group', { name: 'Suggested charts', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(composer.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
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
    .element(composer.getByRole('button', { name: 'What is sent: Rows off', exact: true }))
    .toBeVisible();
  await panel.getByRole('button', { name: 'Clear', exact: true }).click();
  await panel
    .getByRole('region', { name: 'Next step', exact: true })
    .getByRole('button', { name: 'Explore chart ideas', exact: true })
    .click();
  await expect
    .poll(() => model.bodies.map(({ messages }) => messages))
    .toEqual([
      ...sent.map(({ messages }) => messages),
      [
        { role: 'system', content: QUICK_PROMPT },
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

it.each(['OpenData setup', 'model setup', 'waiting', 'running', 'plan', 'reply', 'error'] as const)(
  'the Data placeholder waits for its data during %s',
  async (state) => {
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
    if (state === 'running')
      await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  },
);

it.each(['own', 'another provider'] as const)(
  'restoring a kept key uses only its %s stored choice and waits',
  async (choice) => {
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
  },
);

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
  await expect
    .element(
      panel.getByText('You have unsent changes. Send them or use the reviewed request.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(use).toBeDisabled();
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
  for (const name of ['Send', 'Suggest from this request']) {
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
    .element(composer.getByRole('button', { name: 'Suggest from this request', exact: true }))
    .not.toBeInTheDocument();
  expect(model.bodies).toEqual([]);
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

it.each(['chosen', 'unchosen'] as const)(
  'a waiting dataset describes the request with a %s model',
  async (choice) => {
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
  },
);
