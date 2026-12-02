/** Visible acceptance for setup, progress, the app-made plan and using it in the editor. */
import { outlineQuery, type QueryOutline } from '@openstudio/core/opendata/query-outline';
import { beforeAll, expect, it, onTestFinished } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import {
  buildFindDataChart,
  DATASET,
  findDataKeys,
  modelText,
  modelTools,
  OD_KEY,
  PREVIEW_STEP,
  PROPOSAL_STEP,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  SQL,
  stubFindDataModel,
} from '../test/find-data';
import {
  discoverResponse,
  FAIR_MARKET_RENTS,
  signupRequiredResponse,
  stubOpenData,
  untilAborted,
} from '../test/opendata';
import {
  DATA_LIMITATION_COPY,
  DATA_SHAPING_COPY,
  FIND_DATA_DONE_COPY,
  FIND_DATA_MODEL_COPY,
  findDataPrivacyCopy,
  OPENDATA_GET_KEY_COPY,
  OPENDATA_KEY_COPY,
  OPENDATA_PASTE_COPY,
  OPENDATA_SETUP_COPY,
  REMEMBER_DEVICE_COPY,
  REVISE_DATA_COPY,
  SHOW_QUERY_COPY,
  USE_DATA_COPY,
  VIEW_OPENDATA_COPY,
} from './assistant-copy';
import { DataPlanCard } from './DataPlanCard';
import { FindDataSteps } from './FindDataSteps';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

function openDataNetwork() {
  return stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
}
function cleanComponent() {
  onTestFinished(async () => {
    await cleanup();
  });
}

it('shows two numbered setup steps with OpenData before the model and a checked remember option', async () => {
  await findDataKeys({ openData: false, model: false });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('heading', { name: OPENDATA_SETUP_COPY, exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('heading', { name: FIND_DATA_MODEL_COPY, exact: true }))
    .toBeVisible();
  const steps = panel.getByRole('list').getByRole('listitem');
  expect(steps.elements().map((step) => step.textContent)).toEqual([
    expect.stringContaining(OPENDATA_SETUP_COPY),
    expect.stringContaining(FIND_DATA_MODEL_COPY),
  ]);
  await expect.element(panel.getByText('1', { exact: true })).toBeVisible();
  await expect.element(panel.getByText('2', { exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('link', { name: OPENDATA_SETUP_COPY, exact: true }))
    .toHaveAttribute('href', 'https://tryopendata.ai/sign-up');
  await expect.element(panel.getByText(OPENDATA_PASTE_COPY, { exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('link', { name: OPENDATA_GET_KEY_COPY, exact: true }))
    .toHaveAttribute('href', 'https://tryopendata.ai/settings/api-keys?name=OpenStudio');
  await expect
    .element(panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }))
    .toHaveAttribute('type', 'password');
  const openDataStep = steps.nth(0);
  const remember = openDataStep.getByRole('checkbox', { name: REMEMBER_DEVICE_COPY, exact: true });
  await expect.element(remember).toBeChecked();
  await openDataStep.getByText(REMEMBER_DEVICE_COPY, { exact: true }).click();
  await expect.element(remember).not.toBeChecked();
});

it('marks OpenData done after pasting its key and names both services in the privacy sentence', async () => {
  await findDataKeys({ openData: false, model: true });
  stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect.element(panel.getByText(FIND_DATA_DONE_COPY, { exact: true }).first()).toBeVisible();
  await expect
    .element(panel.getByText(findDataPrivacyCopy('Custom endpoint'), { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('heading', { name: proposedData().proposal.title, exact: true }))
    .toBeVisible();
});

it('shows every ordered sentence and reveals SQL only for its own preview or proposal step', async () => {
  cleanComponent();
  const steps = [
    { sentence: 'Searching OpenData for rent by state.' },
    { sentence: 'Reading the dataset columns.' },
    PREVIEW_STEP,
    PROPOSAL_STEP,
  ];
  const screen = await render(<FindDataSteps steps={steps} />);
  const items = screen.getByRole('listitem');
  for (const [index, step] of steps.entries()) {
    const item = items.nth(index);
    await expect.element(item.getByText(step.sentence, { exact: true })).toBeVisible();
    const disclosure = item.getByRole('button', { name: SHOW_QUERY_COPY, exact: true });
    if (step.sql === undefined) {
      await expect.element(disclosure).not.toBeInTheDocument();
      await expect.element(item.getByRole('code')).not.toBeInTheDocument();
    } else {
      await expect.element(item.getByText(step.sql, { exact: true })).not.toBeVisible();
      await disclosure.click();
      await expect.element(item.getByText(step.sql, { exact: true })).toBeVisible();
      await expect.element(item.getByRole('code')).toHaveTextContent(step.sql);
    }
  }
  expect(items.elements()).toHaveLength(steps.length);
  expect(
    screen
      .getByRole('code')
      .elements()
      .map((code) => code.textContent),
  ).toEqual([PREVIEW_STEP.sql, PROPOSAL_STEP.sql]);
});

it('shows the complete plan, eight preview rows, source and app outline instead of the model SQL', async () => {
  cleanComponent();
  const proposed = proposedData();
  // Deliberately distinct from the SQL: the supplied outline, not prose or SQL from the model, is the display contract.
  const outline: QueryOutline = {
    sources: [DATASET.ref],
    filters: ['Year >= 2020', 'Rent > 0'],
    grouping: ['State'],
    ordering: ['Rent ASC'],
    limit: 8,
  };
  const screen = await render(
    <DataPlanCard
      proposed={proposed}
      outline={outline}
      onUse={() => {}}
      onRevise={() => {}}
      busy={false}
    />,
  );
  await expect
    .element(screen.getByRole('heading', { name: proposed.proposal.title, exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText(proposed.proposal.description, { exact: true }))
    .toBeVisible();
  await expect.element(screen.getByText('9 rows · 2 columns', { exact: true })).toBeVisible();
  const table = screen.getByRole('table');
  expect(
    table
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(RESULT.columns);
  expect(
    table
      .getByRole('cell')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(RESULT.rows.slice(0, 8).flat().map(String));
  await expect
    .element(table.getByRole('cell', { name: 'Hawaii', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(screen.getByText(DATASET.agency ?? '', { exact: true })).toBeVisible();
  await expect.element(screen.getByText(DATASET.name, { exact: true })).toBeVisible();
  await expect.element(screen.getByText('2005–2025', { exact: true })).toBeVisible();
  await expect.element(screen.getByText('Updated Oct 1, 2025', { exact: true })).toBeVisible();
  await expect
    .element(screen.getByRole('link', { name: VIEW_OPENDATA_COPY, exact: true }))
    .toHaveAttribute('href', DATASET.pageUrl);
  await expect
    .element(screen.getByRole('heading', { name: DATA_SHAPING_COPY, exact: true }))
    .toBeVisible();
  for (const sentence of [
    'Year >= 2020',
    'Rent > 0',
    'Grouped by State',
    'Sorted by Rent ASC',
    'First 8 rows',
  ]) {
    await expect.element(screen.getByText(sentence, { exact: true })).toBeVisible();
  }
  await expect.element(screen.getByText(SQL, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole('heading', { name: DATA_LIMITATION_COPY, exact: true }))
    .toBeVisible();
  await expect.element(screen.getByText(DATASET.limitations[0], { exact: true })).toBeVisible();
  await expect
    .element(screen.getByText(DATASET.limitations[1], { exact: true }))
    .not.toBeInTheDocument();
});

/** Resolves a design token to a browser colour without depending on the button's classes. */
function tokenColor(token: string) {
  const sample = document.createElement('span');
  sample.style.color = `var(${token})`;
  document.body.append(sample);
  const color = getComputedStyle(sample).color;
  sample.remove();
  return color;
}

it('makes Use this data primary, calls the actions and disables acceptance while importing', async () => {
  cleanComponent();
  const proposed = proposedData();
  const revisions: string[] = [];
  const uses: string[] = [];
  const props = {
    proposed,
    outline: outlineQuery(SQL),
    onUse: () => {
      uses.push('accepted');
    },
    onRevise: (text: string) => {
      revisions.push(text);
    },
  };
  const screen = await render(<DataPlanCard {...props} busy={false} />);
  const use = screen.getByRole('button', { name: USE_DATA_COPY, exact: true });
  await expect.element(use).toBeVisible();
  expect(getComputedStyle(use.element()).backgroundColor).toBe(tokenColor('--accent'));
  expect(getComputedStyle(use.element()).color).toBe(tokenColor('--accent-ink'));
  await use.click();
  expect(uses).toEqual(['accepted']);
  await screen.getByRole('textbox', { name: REVISE_DATA_COPY, exact: true }).fill('Only show 2025');
  await screen.getByRole('button', { name: 'Send', exact: true }).click();
  expect(revisions).toEqual(['Only show 2025']);
  await screen.rerender(<DataPlanCard {...props} busy />);
  await expect.element(use).toBeDisabled();
  expect(uses).toEqual(['accepted']);
});

it('keeps a pending run alive while the panel closes and reopens from the toolbar', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  const gate = Promise.withResolvers<void>();
  let signal: AbortSignal | undefined;
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': async (_request, next) => {
      signal = next;
      await Promise.race([gate.promise, untilAborted(next)]);
      return Response.json({ ...RESULT, row_count: RESULT.rowCount });
    },
  });
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByText('Checking rent by state.', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Close the assistant', exact: true }).click();
  await expect.element(panel).not.toBeInTheDocument();
  expect(signal?.aborted).toBe(false);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(panel.getByText('Checking rent by state.', { exact: true })).toBeVisible();
  gate.resolve();
  await expect
    .element(panel.getByRole('button', { name: USE_DATA_COPY, exact: true }))
    .toBeEnabled();
  expect(model.bodies[0].messages.filter(({ role }) => role === 'user')).toEqual([
    { role: 'user', content: expect.stringContaining(QUESTION) },
  ]);
});

it('Use this data keeps the panel open and lands on three candidates', async () => {
  await findDataKeys();
  const candidates = ['Rent comparison', 'Rent ranking', 'Rent table'];
  const captions = ['Compares states', 'Ranks rents', 'Lists state rents'];
  stubFindDataModel([
    ...proposalAnswers(),
    () =>
      modelTools(
        candidates.flatMap((title, index) => [
          { name: 'start_candidate', input: { title, caption: captions[index] } },
          { name: 'text_set', input: { key: 'title', text: title } },
        ]),
      ),
    () => modelText('Choose a chart.'),
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: USE_DATA_COPY, exact: true }).click();
  await expect.element(panel).toBeVisible();
  const choices = panel.getByRole('group', { name: 'Suggested charts', exact: true });
  await expect
    .element(choices.getByRole('button', { name: candidates[2], exact: true }))
    .toBeEnabled();
  expect(
    choices
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(candidates.map((title, index) => `${title}${captions[index]}`));
});

it('shows a run error and retries the original find-data request', async () => {
  await findDataKeys();
  const model = stubFindDataModel([proposalAnswers()[0], ...proposalAnswers()]);
  let first = true;
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => {
      if (first) {
        first = false;
        return signupRequiredResponse('https://tryopendata.ai/sign-up');
      }
      return Response.json({ ...RESULT, row_count: RESULT.rowCount });
    },
  });
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByText('Free searches used. Create an account to continue.', { exact: true }))
    .toBeVisible();
  await panel.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect
    .element(panel.getByRole('button', { name: USE_DATA_COPY, exact: true }))
    .toBeEnabled();
  expect(model.bodies[1].messages).toEqual(model.bodies[0].messages);
});

it('never echoes an OpenData key in the conversation or any sent model request', async () => {
  await findDataKeys({ openData: false });
  const model = stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect
    .element(panel.getByRole('button', { name: USE_DATA_COPY, exact: true }))
    .toBeEnabled();
  expect(panel.element().textContent).not.toContain(OD_KEY);
  expect(
    panel
      .getByRole('log')
      .elements()
      .map((log) => log.textContent)
      .join(''),
  ).not.toContain(OD_KEY);
  expect(model.bodies).toHaveLength(3);
  expect(JSON.stringify(model.bodies)).not.toContain(OD_KEY);
});
