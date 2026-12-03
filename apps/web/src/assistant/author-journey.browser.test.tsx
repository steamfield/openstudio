/** One author's hand-offs from a refused data query to a continued chart-editing reply. */
import { FIND_DATA_PROMPT } from '@openstudio/assistant/loop';
import { beforeAll, expect, it } from 'vitest';
import { seeSentPreview, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import {
  buildFindDataChart,
  DATASET,
  findDataKeys,
  type ModelBody,
  modelText,
  modelTools,
  PREVIEW_SQL,
  PREVIEW_STEP,
  proposalAnswers,
  QUESTION,
  RESULT,
  SQL,
  sendFindData,
  stubFindDataModel,
} from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

// The whole journey runs five stages in one test, about 17 s on a CI runner; each wait inside
// keeps the 5 s default.
const JOURNEY_TIMEOUT = 60_000;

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
const SETUP_TITLES = Array.from(
  { length: 39 },
  (_, index) =>
    `Rent setup ${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + (index % 26))}`,
);
const SETUP_DESCRIPTION = 'State rents ready for review';
const SETUP_LABELS = [
  ...SETUP_TITLES.map((title) => `Set the title to “${title}”`),
  `Set the description to “${SETUP_DESCRIPTION}”`,
];
const LIMIT_COPY =
  'Stopped at 40 edits and data checks, the most one reply can make, so a single request can’t run on indefinitely. The changes so far are kept as one step you can undo.';

it(
  'carries corrected OpenData into a chart, then continues a limited setup without losing its edits',
  async () => {
    await findDataKeys();
    const model = stubFindDataModel([
      // Each correction changes the refusal; only a repeated refusal should end this search.
      ...BAD_QUERIES.map(preview),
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
      () =>
        modelTools([
          ...SETUP_TITLES.map((text) => ({ name: 'text_set', input: { key: 'title', text } })),
          { name: 'text_set', input: { key: 'subtitle', text: SETUP_DESCRIPTION } },
          { name: 'text_set', input: { key: 'source', text: 'Beyond this reply' } },
        ]),
      () =>
        modelTools([{ name: 'text_set', input: { key: 'source', text: 'HUD rent estimates' } }]),
      () => modelText('Setup finished.'),
    ]);
    const network = stubOpenData({
      '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
      '/v1/query': ({ body }) => {
        const index =
          body !== null && typeof body === 'object' && 'sql' in body
            ? BAD_QUERIES.indexOf(String(body.sql))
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
    const studio = await buildFindDataChart();
    const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
    const request = panel.getByRole('textbox', { name: 'Request', exact: true });
    await sendFindData(studio);
    const plan = panel.getByRole('region', { name: 'Data plan' });
    await expect
      .element(plan.getByRole('button', { name: 'Use this data', exact: true }))
      .toBeEnabled();
    expect(model.bodies[0].messages).toEqual([
      { role: 'system', content: FIND_DATA_PROMPT },
      { role: 'user', content: `${QUESTION}\n\nChosen dataset: ${DATASET.ref}\n${DATASET.name}` },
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
    const dataRequests = structuredClone(network.requests);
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

    await request.fill('Only rents in 2025');
    await expect.element(request).toHaveValue('Only rents in 2025');
    await plan.getByRole('button', { name: 'Use this data', exact: true }).click();
    const grid = studio.getByRole('grid', { name: 'Data editor' });
    await expect
      .poll(() =>
        grid
          .getByRole('row')
          .elements()
          .map((row) => row.textContent),
      )
      .toEqual(['RowStateRent', ...RESULT.rows.map((row, index) => `${index + 1}${row.join('')}`)]);
    await expect.element(request).toHaveValue('');
    await expect
      .element(panel.getByRole('region', { name: 'Find data steps' }))
      .not.toBeInTheDocument();
    const next = panel.getByRole('region', { name: 'Next step', exact: true });
    await expect
      .poll(() => next.element().textContent)
      .toBe(
        'Next stepThe assistant can suggest charts with a title and description, or you can choose a chart type in Visualize.Suggest chartsChoose a chart typeOr ask for something specificShow Rent by State as a bar chartWrite a title and description that say what the data showsPoint out the highest Rent',
      );
    await next.getByRole('button', { name: EXAMPLE, exact: true }).click();
    await expect.element(request).toHaveValue(EXAMPLE);
    // Capture the whole author-visible request, including the accepted chart's context and tools.
    await seeSentPreview(studio);
    const bodyRegion = studio.getByRole('region', { name: 'Request body', exact: true });
    const chartRequest: unknown = JSON.parse(bodyRegion.element().textContent ?? '');
    await studio.getByRole('button', { name: 'Close', exact: true }).click();
    await panel.getByRole('button', { name: 'Send', exact: true }).click();
    const log = panel.getByRole('log', { name: 'Conversation' });
    const replies = log.getByRole('article', { name: 'Assistant reply' });
    await expect
      .poll(() => replies.nth(0).element().textContent)
      .toBe(`The bar chart is ready.${CHANGES.join('')}Undo`);
    await expect.element(log).toHaveAttribute('aria-busy', 'false');
    expect(model.bodies[6]).toEqual(chartRequest);
    expect(toolResults(model.bodies[7])).toEqual([
      { role: 'tool', tool_call_id: 'call-0', content: COMPUTE_REFUSAL },
    ]);
    expect(toolResults(model.bodies[8])).toEqual([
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
      .poll(() => replies.nth(0).getByRole('list', { name: 'What changed' }).element().textContent)
      .toBe(CHANGES.join(''));
    await expect.element(next).not.toBeInTheDocument();
    await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
    const drawing = studio.getByRole('region', { name: 'Chart preview', exact: true });
    await expect.element(drawing.getByRole('img', { name: /^Bar chart showing/ })).toBeVisible();
    await expect.element(drawing.getByText(TITLE, { exact: true })).toBeVisible();
    await expect.element(drawing.getByText(DESCRIPTION, { exact: true })).toBeVisible();

    await request.fill('Set up the title, description and source for this rent chart');
    await panel.getByRole('button', { name: 'Send', exact: true }).click();
    const limited = replies.nth(1);
    await expect
      .poll(() => limited.element().textContent)
      .toBe(`${SETUP_LABELS.join('')}${LIMIT_COPY}UndoContinue`);
    await expect.element(limited.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
    await expect
      .element(limited.getByRole('button', { name: 'Continue', exact: true }))
      .toBeVisible();
    await expect.element(drawing.getByText(SETUP_TITLES[38], { exact: true })).toBeVisible();
    await expect.element(drawing.getByText(SETUP_DESCRIPTION, { exact: true })).toBeVisible();
    await request.fill('Continue');
    await seeSentPreview(studio);
    const continuation: unknown = JSON.parse(bodyRegion.element().textContent ?? '');
    await studio.getByRole('button', { name: 'Close', exact: true }).click();
    await request.fill('A draft to keep');
    await limited.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect
      .poll(() => replies.nth(2).element().textContent)
      .toBe('Setup finished.Set the source to “HUD rent estimates”Undo');
    await expect.element(log).toHaveAttribute('aria-busy', 'false');
    expect(model.bodies[11]).toEqual(continuation);
    expect(model.bodies[11].messages.slice(0, -1)).toEqual([
      ...model.bodies[10].messages,
      {
        role: 'assistant',
        content: `[This reply ended before it finished: it reached the toolCalls limit. These changes were applied and kept: ${SETUP_LABELS.join('; ')}.]`,
      },
    ]);
    await expect
      .poll(() => log.getByRole('article', { name: 'Your request' }).nth(2).element().textContent)
      .toBe('Continue');
    await expect.element(request).toHaveValue('A draft to keep');
    await expect.element(drawing.getByText(SETUP_TITLES[38], { exact: true })).toBeVisible();
    await expect.element(drawing.getByText(SETUP_DESCRIPTION, { exact: true })).toBeVisible();
    await expect.element(drawing.getByText('HUD rent estimates', { exact: true })).toBeVisible();
    expect(network.requests).toEqual(dataRequests);
  },
  JOURNEY_TIMEOUT,
);

it('ends a fresh data search when the same refusal repeats and discloses the last diagnostic', async () => {
  await findDataKeys();
  const model = stubFindDataModel([preview(BAD_QUERIES[0]), preview(BAD_QUERIES[0])]);
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      Response.json(
        {
          detail: {
            message: sqlError(MISSING[0]),
            code: 'SQL_EXECUTION_ERROR',
            hint: HINT,
          },
        },
        { status: 400 },
      ),
  });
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
  await expect.element(notice.getByRole('button', { name: 'Retry', exact: true })).toBeEnabled();
});
