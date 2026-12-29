/** One author's hand-offs from a refused data query through accepted data to a chart reply. */
import { FIND_DATA_PROMPT } from '@openstudio/assistant/loop';
import { beforeAll, expect, it } from 'vitest';
import { seeSentPreview, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import {
  buildFindDataChart,
  CHOSEN_RENTS,
  findDataKeys,
  PREVIEW_SQL,
  PREVIEW_STEP,
  proposalAnswers,
  QUESTION,
  RESULT,
  SQL,
  sendFindData,
} from '../test/find-data';
import { type ModelBody, modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const WARNING =
  ' A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';
const MISSING = ['missing_rent', 'missing_state', 'missing_year'];
const BAD_QUERIES = MISSING.map((column) => PREVIEW_SQL.replace('AVG(Rent)', `AVG(${column})`));
const HINT = 'Use the Rent column from the dataset schema.';
const sqlError = (column: string) =>
  `Binder Error: Referenced column "${column}" not found in FROM clause`;
const refusal = (column: string) => `${sqlError(column)}. ${HINT}`;
const preview = (sql: string) => () =>
  modelTools([
    { name: 'preview_query', input: { sql, params: [], description: PREVIEW_STEP.sentence } },
  ]);
const toolResults = (body: ModelBody) => body.messages.filter(({ role }) => role === 'tool');

const EXAMPLE = 'Show Rent by State as a bar chart';
const TITLE = 'Hawaii has the highest rent';
const DESCRIPTION = 'Average rent across the selected states';
const COMPUTE = {
  transforms: [
    { filter: { field: 'Rent', gte: 1200 } },
    { aggregate: [{ op: 'max', field: 'Rent', as: 'highest' }], groupby: [] },
  ],
  columns: ['highest'],
};
const COMPUTE_REFUSAL =
  'compute_rows failed: “transforms[0].filter” has no test: it has field, comparison, value. Put the comparison in the key, as in {"field":"Rent","gte":1200}, using one of equal, lt, lte, gt, gte, range, oneOf or valid, or combine filters with and, or, not.' +
  WARNING;
const CHANGES = [
  'Change chart type to Bar',
  `Set the title to “${TITLE}”`,
  `Set the description to “${DESCRIPTION}”`,
];

/** Answers OpenData's discovery and queries, refusing any query in `refused` with its SQL error. */
function rentsNetwork(refused: string[] = []) {
  return stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': ({ body }) => {
      const index =
        body !== null && typeof body === 'object' && 'sql' in body
          ? refused.indexOf(String(body.sql))
          : -1;
      return index >= 0
        ? Response.json(
            {
              detail: {
                message: sqlError(MISSING[index]),
                code: 'SQL_EXECUTION_ERROR',
                hint: HINT,
              },
            },
            { status: 400 },
          )
        : Response.json({ ...RESULT, row_count: RESULT.rowCount });
    },
  });
}

/** Sends the find-data question and waits for its plan to be ready to use. */
async function dataPlan() {
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await sendFindData(studio);
  const plan = panel.getByRole('region', { name: 'Data plan' });
  await expect
    .element(plan.getByRole('button', { name: 'Use this data', exact: true }))
    .toBeEnabled();
  return { studio, panel, plan };
}

/** The editor grid's rows once the plan's rows are imported. */
const IMPORTED_ROWS = [
  'RowStateRent',
  ...RESULT.rows.map((row, index) => `${index + 1}${row.join('')}`),
];

it('corrected OpenData queries reach a data plan whose query opens in OpenData', async () => {
  await findDataKeys();
  // Each correction changes the refusal; only a repeated refusal should end this search.
  const model = stubFindDataModel([...BAD_QUERIES.map(preview), ...proposalAnswers()]);
  const network = rentsNetwork(BAD_QUERIES);
  const { panel } = await dataPlan();
  expect(model.bodies[0].messages).toEqual([
    { role: 'system', content: FIND_DATA_PROMPT },
    { role: 'user', content: `${QUESTION}\n\n${CHOSEN_RENTS}` },
  ]);
  for (const [index] of BAD_QUERIES.entries()) {
    expect(toolResults(model.bodies[index + 1])).toEqual(
      MISSING.slice(0, index + 1).map((column) => ({
        role: 'tool',
        tool_call_id: 'call-0',
        content: `preview_query failed: ${refusal(column)}${WARNING}`,
      })),
    );
  }
  expect(
    network.requests.filter(({ path }) => path === '/v1/query').map(({ body }) => body),
  ).toEqual([
    ...[...BAD_QUERIES, PREVIEW_SQL].map((sql) => ({
      sql,
      params: [],
      row_limit: 50,
      response_format: 'columnar',
    })),
    { sql: SQL, params: [], row_limit: 10000, response_format: 'columnar' },
  ]);
  // The proposal's query is the hand-off to the sandbox; parameter binding has its own test.
  const queryStep = panel
    .getByRole('log', { name: 'Find data progress' })
    .getByRole('listitem')
    .last();
  await queryStep.getByRole('button', { name: 'Show query', exact: true }).click();
  await expect
    .element(queryStep.getByRole('region', { name: 'Query', exact: true }))
    .toHaveTextContent(SQL);
  await expect
    .element(queryStep.getByRole('button', { name: 'Copy', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(queryStep.getByRole('link', { name: 'Open in OpenData', exact: true }))
    .toHaveAttribute(
      'href',
      'https://tryopendata.ai/sandbox?dataset=hud%2Ffair-market-rents&sql=SELECT+State%2C+AVG%28Rent%29+AS+Rent+FROM+%22hud%2Ffair-market-rents%22+WHERE+Year+%3E%3D+2015+GROUP+BY+State+ORDER+BY+Rent+DESC+LIMIT+10',
    );
});

it('Use this data imports the plan’s rows, keeps the request to edit and offers the next step once it is cleared', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  rentsNetwork();
  const { studio, panel, plan } = await dataPlan();
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill('Only rents in 2025');
  await expect.element(request).toHaveValue('Only rents in 2025');
  await plan.getByRole('button', { name: 'Use reviewed request', exact: true }).click();
  await plan.getByRole('button', { name: 'Use this data', exact: true }).click();
  const grid = studio.getByRole('grid', { name: 'Data editor' });
  await expect
    .poll(() =>
      grid
        .getByRole('row')
        .elements()
        .map((row) => row.textContent),
    )
    .toEqual(IMPORTED_ROWS);
  await expect.element(request).toHaveValue(QUESTION);
  await panel.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect.element(request).toHaveValue('');
  await expect
    .element(panel.getByRole('region', { name: 'Find data steps' }))
    .not.toBeInTheDocument();
  await expect
    .poll(() => panel.getByRole('region', { name: 'Next step', exact: true }).element().textContent)
    .toBe(
      'Next stepThe assistant can suggest charts with a title and description, or you can choose a chart type in Visualize.Explore chart ideasChoose a chart typeOr ask for something specificShow Rent by State as a bar chartWrite a title and description that say what the data shows',
    );
});

it('an example request on accepted OpenData sends its previewed body, recovers from a compute refusal and draws the chart', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    ...proposalAnswers(),
    () =>
      modelTools([
        {
          name: 'compute_rows',
          input: {
            ...COMPUTE,
            transforms: [
              { filter: { field: 'Rent', comparison: 'gte', value: 1200 } },
              COMPUTE.transforms[1],
            ],
          },
        },
      ]),
    () => modelTools([{ name: 'compute_rows', input: COMPUTE }]),
    () =>
      modelTools([
        {
          name: 'chartType_choose',
          input: { type: 'bar', assignment: { labels: ['State'], values: ['Rent'] } },
        },
        { name: 'text_set', input: { key: 'title', text: TITLE } },
        { name: 'text_set', input: { key: 'subtitle', text: DESCRIPTION } },
      ]),
    () => modelText('The bar chart is ready.'),
  ]);
  const network = rentsNetwork();
  const { studio, panel, plan } = await dataPlan();
  const dataRequests = structuredClone(network.requests);
  await plan.getByRole('button', { name: 'Use this data', exact: true }).click();
  await expect
    .poll(() =>
      studio
        .getByRole('grid', { name: 'Data editor' })
        .getByRole('row')
        .elements()
        .map((row) => row.textContent),
    )
    .toEqual(IMPORTED_ROWS);
  const next = panel.getByRole('region', { name: 'Next step', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await next.getByRole('button', { name: 'Clear', exact: true }).click();
  await next.getByRole('button', { name: EXAMPLE, exact: true }).click();
  await expect.element(request).toHaveValue(EXAMPLE);
  // Capture the whole author-visible request, including the accepted chart's context and tools.
  await seeSentPreview(studio);
  const bodyRegion = studio.getByRole('region', { name: 'Request body', exact: true });
  const chartRequest: unknown = JSON.parse(bodyRegion.element().textContent ?? '');
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  const log = panel.getByRole('log', { name: 'Conversation' });
  const reply = log.getByRole('article', { name: 'Assistant reply' });
  await expect
    .poll(() => reply.element().textContent)
    .toBe(`The bar chart is ready.${CHANGES.join('')}AppliedUndo`);
  await expect.element(log).toHaveAttribute('aria-busy', 'false');
  expect(model.bodies[3]).toEqual(chartRequest);
  expect(toolResults(model.bodies[4])).toEqual([
    { role: 'tool', tool_call_id: 'call-0', content: COMPUTE_REFUSAL },
  ]);
  expect(toolResults(model.bodies[5])).toEqual([
    { role: 'tool', tool_call_id: 'call-0', content: COMPUTE_REFUSAL },
    {
      role: 'tool',
      tool_call_id: 'call-0',
      content: JSON.stringify({
        columns: ['highest'],
        rows: [{ highest: 1900 }],
        totalRows: 1,
        truncated: false,
        sources: { highest: 'Rent' },
      }),
    },
  ]);
  await expect
    .poll(() => reply.getByRole('list', { name: 'What changed' }).element().textContent)
    .toBe(CHANGES.join(''));
  await expect.element(next).not.toBeInTheDocument();
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
  const drawing = studio.getByRole('region', { name: 'Chart preview', exact: true });
  await expect.element(drawing.getByRole('img', { name: /^Bar chart showing/ })).toBeVisible();
  await expect.element(drawing.getByText(TITLE, { exact: true })).toBeVisible();
  await expect.element(drawing.getByText(DESCRIPTION, { exact: true })).toBeVisible();
  // Computing and charting work on the imported rows, so OpenData sees no further request.
  expect(network.requests).toEqual(dataRequests);
});

it('ends a fresh data search when the same refusal repeats, discloses the last diagnostic and recovers on Retry', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    preview(BAD_QUERIES[0]),
    preview(BAD_QUERIES[0]),
    ...proposalAnswers(),
  ]);
  const network = rentsNetwork([BAD_QUERIES[0]]);
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const notice = panel.getByRole('alert');
  const details = notice.getByRole('button', { name: 'Details', exact: true });
  await expect.element(details).toHaveAttribute('aria-expanded', 'false');
  await expect.element(notice.getByText(refusal(MISSING[0]), { exact: true })).not.toBeVisible();
  await details.click();
  await expect.element(details).toHaveAttribute('aria-expanded', 'true');
  await expect.element(notice.getByText(refusal(MISSING[0]), { exact: true })).toBeVisible();
  await expect
    .poll(() => notice.element().textContent)
    .toBe(
      `The data search kept failing. Try a different question or dataset.Details${refusal(MISSING[0])}Retry`,
    );
  expect(model.bodies.map(toolResults)).toEqual([
    [],
    [
      {
        role: 'tool',
        tool_call_id: 'call-0',
        content: `preview_query failed: ${refusal(MISSING[0])}${WARNING}`,
      },
    ],
  ]);
  expect(
    network.requests.filter(({ path }) => path === '/v1/query').map(({ body }) => body),
  ).toEqual(
    [BAD_QUERIES[0], BAD_QUERIES[0]].map((sql) => ({
      sql,
      params: [],
      row_limit: 50,
      response_format: 'columnar',
    })),
  );
  await expect.element(panel.getByRole('region', { name: 'Data plan' })).not.toBeInTheDocument();
  await notice.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect
    .element(
      panel
        .getByRole('region', { name: 'Data plan' })
        .getByRole('button', { name: 'Use this data', exact: true }),
    )
    .toBeEnabled();
  await expect.element(notice).not.toBeInTheDocument();
});
