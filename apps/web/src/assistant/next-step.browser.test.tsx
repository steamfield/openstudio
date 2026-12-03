/** Rows-to-chart guidance through the real editor, sessions and external network boundary. */
import { pendingTableProject } from '@openstudio/core/new-chart';
import { parseProject } from '@openstudio/core/project';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
  buildFindDataChart,
  findDataKeys,
  modelText,
  proposalAnswers,
  sendFindData,
  stubFindDataModel,
} from '../test/find-data';
import { candidates, openData } from '../test/one-composer';
import { renderStudio } from '../test/studio';
import { buildTurnMessage } from './assistant-preview';
import { forgetKey, keepKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const HEADING = 'Next step';
const SENTENCE =
  'The assistant can suggest charts with a title and description, or you can choose a chart type in Visualize.';
const CHOOSE_SENTENCE = 'Choose a chart type in Visualize.';
const EXAMPLES = [
  'Show Rent by State as a bar chart',
  'Write a title and description that say what the data shows',
  'Point out the highest Rent',
];

it('clears the composer after Use and guides empty chat with local examples, route choices and Suggest charts', async () => {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), ...candidates()]);
  openData();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  const use = panel.getByRole('button', { name: 'Use this data', exact: true });
  await expect.element(use).toBeEnabled();
  await request.fill('Only rents in 2025');
  await expect.element(request).toHaveValue('Only rents in 2025');
  await use.click();
  await expect
    .element(
      studio.getByRole('grid', { name: 'Data editor' }).getByText('Illinois', { exact: true }),
    )
    .toBeVisible();
  await expect.element(request).toHaveValue('');
  await expect.element(panel.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  const next = panel.getByRole('region', { name: 'Next step', exact: true });
  await expect.element(next.getByRole('heading', { name: HEADING, exact: true })).toBeVisible();
  await expect
    .element(next)
    .toHaveTextContent(
      `${HEADING}${SENTENCE}Suggest chartsChoose a chart typeOr ask for something specific${EXAMPLES.join('')}`,
    );
  expect(
    next
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(['Suggest charts', 'Choose a chart type', ...EXAMPLES]);
  const sent = structuredClone(model.bodies);
  for (const example of EXAMPLES) {
    await next.getByRole('button', { name: example, exact: true }).click();
    await expect.element(request).toHaveValue(example);
    await expect.element(request).toHaveFocus();
    expect(model.bodies).toEqual(sent);
  }
  await request.fill('Keep this chat draft');
  await next.getByRole('button', { name: 'Choose a chart type', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(next).toBeVisible();
  await expect
    .element(next.getByRole('button', { name: 'Suggest charts', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(next)
    .toHaveTextContent(
      `${HEADING}${CHOOSE_SENTENCE}Choose a chart typeOr ask for something specific${EXAMPLES.join('')}`,
    );
  await expect.element(request).toHaveValue('Keep this chat draft');
  await studio.getByRole('link', { name: /^Publish/ }).click();
  await expect.element(next).toBeVisible();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect.element(request).toHaveValue('Keep this chat draft');
  expect(model.bodies).toEqual(sent);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart route');
  // Read the chart through its public store, including the rows the accepted data plan wrote.
  const { store } = await openStore();
  await expect.poll(async () => (await store.get(route.id))?.body !== undefined).toBe(true);
  const saved = await store.get(route.id);
  if (!saved) throw new Error('Expected saved chart');
  await next.getByRole('button', { name: 'Suggest charts', exact: true }).click();
  const group = panel.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: 'Table', exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(['ComparisonCompares companies', 'RankingRanks companies', 'TableLists companies']);
  await expect.element(next).not.toBeInTheDocument();
  await expect.element(request).toHaveValue('');
  expect(model.bodies[3].messages.filter(({ role }) => role === 'user')).toEqual([
    {
      role: 'user',
      content: buildTurnMessage(
        parseProject(saved.body),
        false,
        'Suggest charts that show what this data says, each with a title and description.',
      ).text,
    },
  ]);
});

it('empty guidance disappears after Send and stays absent for a restored conversation and a chart without data', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText('Revenue differs across companies.')]);
  const studio = await renderStudio({ hash: '#/data', charts: [pendingTableProject('No data')] });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const next = panel.getByRole('heading', { name: HEADING, exact: true });
  await expect.element(next).toBeVisible();
  await panel.getByRole('textbox', { name: 'Request', exact: true }).fill('Explain this data');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(panel.getByRole('log', { name: 'Conversation' }))
    .toHaveTextContent('Explain this dataRevenue differs across companies.');
  await expect.element(next).not.toBeInTheDocument();
  const sent = structuredClone(model.bodies);
  const chartHash = location.hash;
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.element(panel).not.toBeInTheDocument();
  location.hash = chartHash;
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect
    .element(panel.getByRole('log', { name: 'Conversation' }))
    .toHaveTextContent('Explain this dataRevenue differs across companies.');
  await expect.element(next).not.toBeInTheDocument();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.element(panel).not.toBeInTheDocument();
  const { store } = await openStore();
  const empty = (await store.list()).find(({ title }) => title === 'No data');
  if (!empty) throw new Error('Expected empty chart');
  location.hash = `#/chart/${empty.id}/data`;
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await expect.element(next).not.toBeInTheDocument();
  expect(model.bodies).toEqual(sent);
});

it('empty guidance explains a missing model and is removed in a viewer', async () => {
  await findDataKeys({ model: false });
  await forgetKey('openrouter');
  await keepKey('openrouter', 'test-openrouter-key', { remember: false });
  const original = globalThis.fetch;
  const bodies: unknown[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('https://openrouter.ai/')) return original(input, init);
    if (request.method === 'GET')
      return Response.json({
        data: [{ id: 'test-model', name: 'Test model', supported_parameters: ['tools'] }],
      });
    bodies.push(await request.json());
    return modelText();
  });
  onTestFinished(async () => {
    await forgetKey('openrouter');
    vi.unstubAllGlobals();
  });
  const model = { bodies };
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const next = panel.getByRole('region', { name: 'Next step', exact: true });
  await expect.element(next.getByRole('heading', { name: HEADING, exact: true })).toBeVisible();
  await expect
    .element(next.getByRole('button', { name: 'Suggest charts', exact: true }))
    .toBeDisabled();
  await expect
    .element(next.getByRole('button', { name: 'Suggest charts', exact: true }))
    .toHaveAccessibleDescription('Choose a model to send');
  await expect.element(next.getByText('Choose a model to send', { exact: true })).toBeVisible();
  expect(model.bodies).toEqual([]);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart route');
  await holdChartLock(route.id, true);
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeDisabled();
  await expect.element(next).not.toBeInTheDocument();
  expect(model.bodies).toEqual([]);
});
