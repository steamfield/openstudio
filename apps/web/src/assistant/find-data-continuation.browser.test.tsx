/** Real imports, their editable receipts and subsequent chart replies. */
import { pendingTableProject } from '@openstudio/core/new-chart';
import { importedFromResult } from '@openstudio/core/opendata/columnar';
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import { applied } from '@openstudio/core/operations/social-layout.test-support';
import { chartOf } from '@openstudio/core/spec-kind';
import { beforeAll, expect, it } from 'vitest';
import { openStore } from '../store/open-store';
import { seeSentPreview, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { saveStatus } from '../test/autosave';
import {
  buildFindDataChart,
  DATASET,
  findDataKeys,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  renderFindDataSession,
  sendFindData,
  sendSessionFindData,
} from '../test/find-data';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { openedChartId, savedProject } from '../test/opened-chart-id';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { buildTurnMessage } from './assistant-preview';
import { expectTranscript, sentBody } from './assistant-session.test-support';
import { planReady, queryNetwork } from './find-data-session.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const income =
  'Top 5 US states for median household income in 2024, excluding DC and territories, highest first. Make a horizontal bar chart with dollar labels.';
const names = ['Massachusetts', 'New Jersey', 'Maryland', 'Hawaii', 'California'];
const incomes = [104828, 104294, 102905, 100745, 100149];
const census = {
  provider: 'census',
  slug: 'median-household-income',
  name: 'State Median Household Income (ACS)',
};
const dataset = 'census/median-household-income';
const sql = `SELECT state_name, median_household_income FROM "${dataset}" WHERE year = 2024 AND state_name NOT IN ('District of Columbia', 'Puerto Rico') ORDER BY median_household_income DESC LIMIT 5`;
const table = {
  columns: ['state_name', 'median_household_income'],
  types: ['VARCHAR', 'INTEGER'],
  rows: names.map((name, i) => [name, incomes[i]]),
  row_count: 5,
  truncated: false,
  warnings: [],
};
const propose = (dataset: string, sql: string) => () =>
  modelTools([
    {
      name: 'propose_data',
      input: { dataset, sql, params: [], title: 'Proposed rows', description: 'Rows for review.' },
    },
  ]);
const title = (text: string) => () =>
  modelTools([{ name: 'text_set', input: { key: 'title', text } }]);
const revise = () =>
  modelTools([{ name: 'revise_opendata', input: { question: 'Rewritten query question' } }]);
function controls(studio: Awaited<ReturnType<typeof renderStudio>>) {
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  async function ask(text: string) {
    await request.fill(text);
    await button('Send').click();
  }
  return { panel, request, button, ask };
}

it('I2 keeps the edited first question and follow-up until an explicit edit-only Send', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    propose(dataset, sql),
    () => modelText(),
    propose(dataset, sql),
    () => modelText(),
    () =>
      modelTools([
        {
          name: 'chartType_choose',
          input: {
            type: 'bar',
            assignment: { labels: ['state_name'], values: ['median_household_income'] },
          },
        },
        { name: 'labels_setDataLabels', input: { choice: 'all' } },
        { name: 'labels_setFormat', input: { prefix: '$' } },
        { name: 'text_set', input: { key: 'title', text: 'State incomes' } },
      ]),
    () => modelText('Updated the title.'),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([census]),
    '/v1/query': () => Response.json(table),
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  const { panel, request, button, ask } = controls(studio);
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('Household income');
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', { name: 'Use this dataset' }).click();
  await expect.element(request).toHaveValue('Household income');
  await ask(income);
  const use = button('Use this data');
  await expect.element(use).toBeEnabled();
  const extra = 'Title it “State incomes”.';
  await ask(extra);
  await expect.element(use).toBeEnabled();
  const before = structuredClone(model.bodies);
  await use.click();
  await expect.element(panel.getByRole('heading', { name: 'Data replaced' })).toHaveFocus();
  await expect.element(request).toHaveValue(`${income}\n\n${extra}`);
  await button('Edit').click();
  await expect.element(request).toHaveFocus();
  await seeSentPreview(studio);
  const preview = JSON.parse(
    studio.getByRole('region', { name: 'Request body', exact: true }).element().textContent ?? '',
  );
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  expect(model.bodies).toEqual(before);
  await button('Send').click();
  await expect.element(panel.getByText('Updated the title.', { exact: true })).toBeVisible();
  await expect.element(button('Clear')).not.toBeInTheDocument();
  expect(model.bodies[4]).toEqual(preview);
  const log = panel.getByRole('log', { name: 'Conversation' });
  await expect
    .poll(() =>
      log
        .getByRole('article')
        .elements()
        .map((entry) => entry.textContent),
    )
    .toEqual([
      `${income}\n\n${extra}`,
      'Updated the title.Change chart type to BarShow all data labelsSet label prefix to “$”Set the title to “State incomes”AppliedUndo',
    ]);
  await button('Close the assistant').click();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Assistant: Change chart type to Bar');
  expect(model.bodies[4].tools.map((tool) => tool.function.name)).not.toContain('revise_opendata');
  expect(model.bodies[4].messages.map(({ role }) => role)).toEqual(['system', 'user']);
  expect(model.bodies[4].messages.at(-1)?.content).toContain(
    'The data change is complete: 5 rows and 2 columns are in the chart. Edit the chart with them.\n\nAuthor request:\n' +
      income +
      '\n\n' +
      extra,
  );
  await expect
    .poll(async () =>
      (await savedProject()).source.map((row) => [row.state_name, row.median_household_income]),
    )
    .toEqual(table.rows);
});

const fred = 'fred/unemployment-rate';
const monthly = Array.from({ length: 48 }, (_, i) => [
  new Date(Date.UTC(2019, i, 1)).toISOString().slice(0, 10),
  i === 15 ? 14.8 : 4,
]);
const rate = {
  columns: ['date', 'unemployment_rate'],
  types: ['DATE', 'DOUBLE'],
  rows: monthly,
  truncated: false,
  warnings: [],
  row_count: 48,
};
const query = `SELECT date, unemployment_rate FROM "${fred}" ORDER BY date`;
const originalTitle = 'Unemployment Rate, 2019 to 2021';
function unemployment() {
  const proposal = proposedData();
  const pageUrl = `https://tryopendata.ai/datasets/${fred}`;
  const result = { ...rate, rows: monthly.slice(0, 36), rowCount: 36 };
  const before = {
    ...proposal,
    proposal: { ...proposal.proposal, sql: `${query} LIMIT 36`, dataset: fred },
    dataset: { provider: 'fred', pageUrl, agency: 'Federal Reserve' },
    result,
    imported: importedFromResult(result),
  };
  return applied(pendingTableProject(originalTitle), [
    openDataImportCall(before, { pageUrl, retrievedAt: before.retrievedAt }),
    {
      name: 'chartType.choose',
      input: { type: 'line', assignment: { labels: ['date'], values: ['unemployment_rate'] } },
    },
    { name: 'axis.setAffixes', input: { axis: 'y', prefix: '', suffix: '%' } },
    {
      name: 'annotation.add',
      input: { draft: { kind: 'text', x: '2020-04-01', y: '14.8', text: 'April 2020: 14.8%' } },
    },
  ]);
}

it('U warns about the stale headline and keeps the note through Undo, Redo and reopening', async () => {
  await findDataKeys();
  const wanted = 'US unemployment, 2019–2022';
  const instruction = `Extend this same monthly series through December 2022 and change the title to ‘${wanted}’. Keep my annotation.`;
  const model = stubFindDataModel([
    revise,
    propose(fred, query),
    () => modelText(),
    title(wanted),
    () => modelText('Title updated.'),
  ]);
  stubOpenData({ '/v1/query': () => Response.json(rate) });
  const studio = await renderFindDataSession({ flagged: false, project: unemployment() });
  const { session, editor } = studio.read();
  session.setSendRows(true);
  session.send(instruction);
  await expect.poll(() => session.view().findData?.review?.status).toBe('current');
  await expect.poll(() => session.view().running).toBe(false);
  expect(session.view().findData?.review?.options[0].periods).toEqual({
    before: 'January 2019 through December 2021',
    after: 'January 2019 through December 2022',
    warnings: ['Title still says 2019 to 2021. New rows cover January 2019 through December 2022.'],
  });
  const history = () => editor.commandDeps.getState().history;
  const before = history().present;
  expect(await session.useProposal()).toBe(true);
  const after = history().present;
  expect(history().past).toEqual([{ project: before, label: 'Use OpenData data' }]);
  expect(after.source.map((row) => [row.date, row.unemployment_rate])).toEqual(monthly);
  expect(chartOf(after.spec)?.annotations).toEqual(chartOf(before.spec)?.annotations);
  expect(chartOf(after.spec)?.encoding).toEqual(chartOf(before.spec)?.encoding);
  expect(after.spec.chrome?.title).toBe(originalTitle);
  const entries = [
    { role: 'you' as const, text: instruction },
    {
      role: 'assistant' as const,
      text: 'The OpenData result is ready for review.',
      status: 'done',
      changes: [],
    },
    { role: 'divider' as const, text: 'Data changed: 36 rows to 48 rows.' },
  ];
  expectTranscript(session, entries);
  expect(session.view().sendRows).toBe(false);
  expect(session.view().receipt?.request.brief).toEqual([instruction]);
  editor.undo();
  await expect.poll(() => session.view().receipt?.status).toBe('withdrawn');
  expect(editor.commandDeps.getState().assistant?.continuation).toBeUndefined();
  expect(history().present).toEqual(before);
  editor.redo();
  await expect.poll(() => session.view().receipt?.status).toBe('accepted');
  expect(history().present).toEqual(after);
  await editor.commandDeps.chart?.flush();
  await studio.reopen();
  const reopened = studio.read().session;
  expect(reopened.view().receipt?.status).toBe('restored');
  expectTranscript(reopened, entries);
  const context = { continuation: { rows: 48, columns: 2 } };
  const preview = sentBody(reopened.preview(instruction, context));
  reopened.send(instruction, context);
  await expect.poll(() => reopened.view().running).toBe(false);
  expect(model.bodies[3]).toEqual(preview);
  expect(model.bodies[3].messages.map((m) => m.role)).toEqual(['system', 'user']);
  expect(model.bodies[3].tools.map((tool) => tool.function.name)).not.toContain('revise_opendata');
  expect(
    studio
      .read()
      .editor.commandDeps.getState()
      .history.past.map((entry) => entry.label),
  ).toEqual([`Assistant: Set the title to “${wanted}”`]);
  expect(reopened.view().receipt).toBeUndefined();
  expectTranscript(reopened, [
    ...entries,
    { role: 'divider', text: 'Earlier messages weren’t sent.' },
    { role: 'you', text: instruction },
    {
      role: 'assistant',
      text: 'Title updated.',
      status: 'done',
      changes: [
        { label: `Set the title to “${wanted}”`, operation: 'text.set', ref: 'chrome:title' },
      ],
    },
  ]);
});

async function rentReview(...after: ReturnType<typeof proposalAnswers>) {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), ...after]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const controlsForChart = controls(studio);
  await expect.element(controlsForChart.button('Use this data')).toBeEnabled();
  return { studio, model, ...controlsForChart };
}

it('keeps an unsent chat draft separate when a rows-only request is accepted', async () => {
  const { request, button, model } = await rentReview();
  const before = structuredClone(model.bodies);
  await button('Back to chat').click();
  await request.fill('Keep these words');
  await button('Review result').click();
  await button('Use this data').click();
  await expect.element(request).toHaveValue('Keep these words');
  await button('Use saved request').click();
  await expect.element(request).toHaveValue(QUESTION);
  await request.fill('Find the next year');
  await button('Change data').click();
  await expect.element(request).toHaveValue('Find the next year');
  await button('Use saved request').click();
  await expect.element(request).toHaveValue(QUESTION);
  await button('Clear').click();
  await expect.element(request).toHaveValue('Keep these words');
  await expect.element(button('Use saved request')).not.toBeInTheDocument();
  expect(model.bodies).toEqual(before);
});

it('a failed save leaves the unfinished request editable and choosing a chart type needs no model', async () => {
  const { studio, request, button, model } = await rentReview();
  const before = structuredClone(model.bodies);
  failChartWrites();
  await button('Use this data').click();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  await expect.element(request).toHaveValue(QUESTION);
  await request.fill('Keep the states');
  await button('Choose a chart type').click();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type' }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(request).toHaveValue('');
  expect(model.bodies).toEqual(before);
});

it('I2 to I3 carries only the confirmed proposed title and keeps it after an unrelated answer', async () => {
  await findDataKeys();
  const heading = 'Household income by state, 2024';
  const askYear = 'Can we include the year?';
  const answer = `Private detail. Shall I add the year column and use the title “${heading}”?`;
  const nextSql = sql.replace(' FROM', ', year FROM');
  const model = stubFindDataModel([
    propose(dataset, sql),
    () => modelText(),
    () => modelText(answer),
    revise,
    propose(dataset, nextSql),
    () => modelText(),
    () => modelText('No chart changes.'),
    title(heading),
    () => modelText('Applied.'),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([census]),
    '/v1/query': ({ body }) =>
      Response.json(
        (body as { sql: string }).sql === sql
          ? table
          : {
              ...table,
              columns: [...table.columns, 'year'],
              types: [...table.types, 'INTEGER'],
              rows: table.rows.map((row) => [...row, 2024]),
            },
      ),
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  const { panel, request, button, ask } = controls(studio);
  await studio.getByRole('textbox', { name: 'Search public data' }).fill(income);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', { name: 'Use this dataset' }).click();
  await expect.element(request).toHaveValue(income);
  await button('Send').click();
  await button('Use this data').click();
  await button('Change data').click();
  await ask(askYear);
  await expect.element(panel.getByText(answer, { exact: true })).toBeVisible();
  await ask('yes');
  await button('Include previous request').click();
  await button('Use this data').click();
  const confirmed = [askYear, `Title: ${heading}`, 'yes'].join('\n\n');
  await expect.element(request).toHaveValue(confirmed);
  await ask('What columns are available?');
  await expect.element(panel.getByText('No chart changes.', { exact: true })).toBeVisible();
  await button('Use saved request').click();
  await expect.element(request).toHaveValue(confirmed);
  expect(model.bodies[6].messages.map((m) => m.role)).toEqual(['system', 'user']);
  expect(JSON.stringify(model.bodies[6])).not.toContain('Private detail');
  const { store } = await openStore();
  await expect
    .poll(async () => (await store.getAssistant(openedChartId()))?.continuation)
    .toEqual({
      brief: [askYear, `Title: ${heading}`, 'yes'],
      rows: 5,
      columns: 3,
      source: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
  const followUp = 'Now apply the exact title I requested in my last message.';
  await request.fill(followUp);
  await button('Include previous request for context').click();
  const complete = `Previous request for reference only:
${confirmed}

Current task:
${followUp}`;
  await expect.element(request).toHaveValue(complete);
  await button('Send').click();
  await expect.element(panel.getByText('Applied.', { exact: true })).toBeVisible();
  expect(model.bodies[7].messages.at(-1)?.content).toContain(`Author request:
${complete}`);
  expect(JSON.stringify(model.bodies[7])).not.toContain('Private detail');
});

it('a mismatched replacement record drops its draft, a matching one restores it and New conversation clears it', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const { session, editor } = studio.read();
  expect(await session.useProposal()).toBe(true);
  const record = editor.commandDeps.getState().assistant;
  if (!record?.continuation) throw new Error('Missing saved request');
  session.replaceRecord({
    ...record,
    continuation: { ...record.continuation, source: '0'.repeat(64) },
  });
  expect(session.view().receipt).toBeUndefined();
  expect(session.view().transcript).toEqual(record.transcript);
  session.replaceRecord(record);
  expect(session.view().receipt?.request).toEqual(record.continuation);
  session.newConversation();
  expect(session.view().receipt).toBeUndefined();
  expect(editor.commandDeps.getState().assistant).toEqual({
    sendRows: false,
    acceptedPublicSource: record.acceptedPublicSource,
    transcript: { entries: [] },
  });
});

it('a long headline needs confirmed wording before it can become a draft', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  const { panel, request, ask, button } = controls(studio);
  await expect.element(request).toHaveValue(QUESTION);
  const title = 'Title: Rent by state';
  const long = `${'a'.repeat(20_000)} ${title}`;
  await ask(long);
  const keep = panel.getByRole('textbox', { name: 'Request to keep' });
  await expect.element(keep).toHaveValue(long);
  await expect.element(button('Use this data')).toBeDisabled();
  await keep.fill(title);
  await button('Keep this wording').click();
  await button('Use this data').click();
  await expect.element(request).toHaveValue(title);
});

it.each(['Retry', 'Redo'])(
  'a partial reply after a model change keeps the request until %s',
  async (action) => {
    await findDataKeys();
    const invalid = () =>
      modelTools([{ name: 'text_set', input: { key: 'title', text: 'Income in 1987' } }]);
    const model = stubFindDataModel([
      ...proposalAnswers(),
      title('Rent'),
      invalid,
      invalid,
      title('State rents'),
      () => modelText('Fixed.'),
    ]);
    queryNetwork();
    const studio = await renderFindDataSession();
    await sendSessionFindData(studio);
    await planReady(studio);
    const { session, editor } = studio.read();
    expect(await session.useProposal()).toBe(true);
    session.chooseModel('another-model');
    const context = { continuation: { rows: 9, columns: 2 } };
    const preview = sentBody(session.preview(QUESTION, context));
    session.send(QUESTION, context);
    await expect.poll(() => session.view().running).toBe(false);
    expect(model.bodies[3]).toEqual(preview);
    expect(session.view().transcript.entries.at(-1)).toMatchObject({
      role: 'assistant',
      status: 'failed',
      changes: [{ operation: 'text.set', ref: 'chrome:title', label: 'Set the title to “Rent”' }],
    });
    expect(session.view().receipt?.request.brief).toEqual([QUESTION]);
    expect(session.view().receipt?.status).toBe('changed');
    if (action === 'Retry') {
      const answer = session.view().transcript.entries.at(-1);
      if (!answer) throw new Error('Expected a failed reply.');
      session.retry(answer.id, { undo: true });
      await expect.poll(() => session.view().running).toBe(false);
      expect(session.view().transcript.entries.at(-1)).toMatchObject({
        status: 'done',
        text: 'Fixed.',
      });
      expect(session.view().receipt).toBeUndefined();
      return;
    }
    editor.undo();
    editor.undo();
    await expect.poll(() => session.view().receipt?.status).toBe('withdrawn');
    expect(session.failedRequest()).toBeUndefined();
    editor.redo();
    await expect.poll(() => session.view().receipt).toBeUndefined();
    expect(session.failedRequest()).toBeUndefined();
  },
);

function rentBars() {
  const plan = proposedData();
  return applied(pendingTableProject('Rent'), [
    openDataImportCall(plan, { pageUrl: DATASET.pageUrl, retrievedAt: plan.retrievedAt }),
    {
      name: 'chartType.choose',
      input: { type: 'bar', assignment: { labels: ['State'], values: ['Rent'] } },
    },
  ]);
}

async function revisedRent(...after: ReturnType<typeof proposalAnswers>) {
  await findDataKeys();
  const model = stubFindDataModel([
    revise,
    () => modelTools([{ name: 'propose_data', input: proposedData().proposal }]),
    () => modelText(),
    ...after,
  ]);
  queryNetwork();
  const project = rentBars();
  const studio = await renderStudio({ hash: '#/data', project });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const chat = controls(studio);
  await chat.ask('Refresh rents');
  await chat.button('Use this data').click();
  await expect.element(chat.request).toHaveValue('Refresh rents');
  return { studio, model, project, ...chat };
}

it('Change data followed by Undo restores ordinary typing and Send', async () => {
  const { studio, project, request, panel, button, model } = await revisedRent(() =>
    modelText('Ready.'),
  );
  await button('Change data').click();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Use OpenData data');
  await undo.click();
  await expect
    .element(
      panel.getByText(
        'The remaining request was set aside because its data is no longer current.',
        { exact: true },
      ),
    )
    .toBeVisible();
  const words = 'Which states are listed?';
  await request.fill(words);
  await expect.element(request).toHaveValue(words);
  await button('Send').click();
  await expect.element(panel.getByText('Ready.', { exact: true })).toBeVisible();
  expect(model.bodies[3].messages.slice(1)).toEqual([
    { role: 'user', content: buildTurnMessage(project, false, words).text },
  ]);
});

it.each(['Cancel', 'Apply'])(
  '%s on a paused highlight updates the receipt and saved request together',
  async (action) => {
    const { panel, button, ask } = await revisedRent(
      () => modelTools([{ name: 'colors_setHighlight', input: { values: ['Illinois'] } }]),
      () => modelText('Done.'),
    );
    const receipt = panel.getByRole('heading', { name: 'Data replaced' });
    const saved = button('Use saved request');
    const { store } = await openStore();
    const read = () => store.getAssistant(openedChartId());
    await ask('Make Illinois stand out');
    await expect.element(button('Apply')).toBeVisible();
    await expect.element(receipt).toBeVisible();
    await expect.element(saved).toBeVisible();
    await expect.poll(async () => (await read())?.continuation?.brief).toEqual(['Refresh rents']);
    const before = (await read())?.continuation;
    await button(action).click();
    const status = action === 'Apply' ? 'done' : 'hostEnded';
    await expect
      .poll(async () => {
        const record = await read();
        const reply = record?.transcript.entries.at(-1);
        return [
          reply?.role === 'assistant' && reply.status,
          reply?.role === 'assistant' && reply.error,
          record?.continuation,
        ];
      })
      .toEqual([
        status,
        action === 'Apply'
          ? undefined
          : 'Skipped “Highlight Illinois” and the rest of the request. Nothing changed.',
        action === 'Apply' ? undefined : before,
      ]);
    if (action === 'Apply') {
      await expect.element(receipt).not.toBeInTheDocument();
      await expect.element(saved).not.toBeInTheDocument();
    } else {
      await expect.element(receipt).toBeVisible();
      await expect.element(saved).toBeVisible();
    }
  },
);

it('a batch conversion carries the edit request across one data boundary', async () => {
  await findDataKeys();
  const project = rentBars();
  const instruction = 'Show rent in both years and give it a title.';
  stubFindDataModel([
    revise,
    propose(DATASET.ref, 'SELECT State, Rent, Year FROM "hud/fair-market-rents"'),
    () => modelText(),
  ]);
  stubOpenData({
    '/v1/query': () =>
      Response.json({
        ...RESULT,
        columns: ['State', 'Rent', 'Year'],
        types: ['VARCHAR', 'DOUBLE', 'INTEGER'],
        rows: [
          ['Illinois', 1100, 2023],
          ['Illinois', 1200, 2024],
          ['Iowa', 800, 2023],
          ['Iowa', 900, 2024],
        ],
        row_count: 4,
      }),
  });
  const studio = await renderFindDataSession({ flagged: false, project });
  const { session, editor } = studio.read();
  session.send(instruction);
  await expect
    .poll(() => session.view().findData?.review?.options.map((o) => o.route))
    .toContain('line');
  const option = session.view().findData?.review?.options.find((o) => o.route === 'line');
  expect(await session.useProposal(option, true)).toBe(true);
  expect(session.view().receipt?.request.brief).toEqual([instruction]);
  expect(session.view().transcript.entries.at(-1)).toEqual({
    id: expect.any(String),
    role: 'divider',
    text: 'Data changed: 9 rows to 4 rows.',
  });
  expect(editor.commandDeps.getState().history.past.map((entry) => entry.label)).toEqual([
    'Use OpenData data',
  ]);
});

it('a follow-up replacing a stale review belongs to the new brief only after confirmation', async () => {
  await findDataKeys();
  const revision = [revise, propose(fred, query), () => modelText()];
  stubFindDataModel([...revision, ...revision, propose(fred, query), () => modelText()]);
  stubOpenData({ '/v1/query': () => Response.json(rate) });
  const studio = await renderFindDataSession({ flagged: false, project: unemployment() });
  const { session, editor } = studio.read();
  const ready = () => expect.poll(() => session.view().findData?.review?.status).toBe('current');
  session.send('Extend through December');
  await ready();
  expect(await session.useProposal()).toBe(true);
  session.clearContinuation();
  const ask = 'Show monthly unemployment.';
  session.send(ask);
  await ready();
  editor.undo();
  await expect.poll(() => session.view().findData?.review?.status).toBe('stale');
  const followUp = 'Keep my April note.';
  session.reviseProposal(followUp);
  expect(session.view().findData?.request.brief).toEqual([ask]);
  session.resolveReplacement(true);
  await ready();
  expect(session.view().findData?.request.brief).toEqual([ask, followUp]);
});

it('Continue after a limited continuation stays edit-only and completes the receipt', async () => {
  const { studio, request, button, model, panel } = await rentReview(
    () =>
      new Response(
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } },
      ),
    title('Rent by state'),
    () => modelText('Finished.'),
  );
  await button('Use this data').click();
  await expect.element(request).toHaveValue(QUESTION);
  await button('Send').click();
  await expect.element(button('Continue')).toBeVisible();
  await expect.element(button('Use saved request')).toBeVisible();
  const { store } = await openStore();
  await expect
    .poll(async () => (await store.getAssistant(openedChartId()))?.continuation?.brief)
    .toEqual([QUESTION]);
  await request.fill('Continue');
  await seeSentPreview(studio);
  const preview = JSON.parse(
    studio.getByRole('region', { name: 'Request body', exact: true }).element().textContent ?? '',
  );
  await studio.getByRole('button', { name: 'Close', exact: true }).click();
  await button('Continue').click();
  await expect.element(panel.getByText('Finished.', { exact: true })).toBeVisible();
  expect(model.bodies[4].tools).toEqual(model.bodies[3].tools);
  expect(model.bodies[4]).toEqual(preview);
  await expect
    .poll(async () => (await store.getAssistant(openedChartId()))?.continuation)
    .toBeUndefined();
  await expect.element(button('Use saved request')).not.toBeInTheDocument();
});

it.each(['edited', 'legacy'])(
  'Retry after reopening a failed %s receipt stays edit-only and resolves it',
  async (kind) => {
    await findDataKeys();
    const model = stubFindDataModel([
      ...proposalAnswers(),
      () => Response.json({ error: { message: 'Invalid request' } }, { status: 400 }),
      title('Rent by state'),
      () => modelText('Finished.'),
    ]);
    queryNetwork();
    const studio = await renderFindDataSession();
    await sendSessionFindData(studio);
    await planReady(studio);
    const { session, editor } = studio.read();
    expect(await session.useProposal()).toBe(true);
    const words = kind === 'legacy' ? QUESTION : 'Title it Rent';
    const context = { continuation: { rows: 9, columns: 2 } };
    session.send(words, context);
    await expect.poll(() => session.view().running).toBe(false);
    await editor.commandDeps.chart?.flush();
    if (kind === 'legacy') {
      const record = await studio.store.getAssistant(studio.id);
      if (!record) throw Error('Expected a saved conversation.');
      const { requestMode: _mode, ...legacy } = record;
      await studio.store.putAssistant(studio.id, legacy);
    }
    await studio.reopen();
    const reopened = studio.read().session;
    expect(reopened.view().receipt?.status).toBe('restored');
    const answer = reopened.view().transcript.entries.at(-1);
    if (answer?.role !== 'assistant' || answer.status !== 'providerError')
      throw Error('Expected a failed reply.');
    expect(reopened.failedRequest()).toEqual({ text: words, context });
    reopened.retry(answer.id);
    await expect.poll(() => reopened.view().running).toBe(false);
    expect(model.bodies[4]).toEqual(model.bodies[3]);
    expect(reopened.view().receipt).toBeUndefined();
  },
);

it('editing a failed continuation keeps the accepted rows and the edit-only tools', async () => {
  const { studio, request, button, model, panel, ask } = await rentReview(
    () => Response.json({ error: { message: 'Invalid request' } }, { status: 400 }),
    () => modelText('Finished.'),
  );
  await button('Use this data').click();
  await expect.element(request).toHaveValue(QUESTION);
  await ask('Title the chart');
  await expect.element(button('Edit request')).toBeVisible();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: DATASET.name, exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await button('Edit request').click();
  await studio.getByRole('button', { name: 'Replace draft', exact: true }).click();
  await expect.element(request).toHaveValue('Title the chart');
  await expect.element(button('Change data')).toBeVisible();
  await ask('Title it Rent');
  await expect.element(panel.getByText('Finished.', { exact: true })).toBeVisible();
  expect(model.bodies[4].tools).toEqual(model.bodies[3].tools);
  expect(model.bodies[4].tools.map((tool) => tool.function.name)).not.toContain('revise_opendata');
  expect(model.bodies[4].messages.at(-1)?.content).toContain(
    'The data change is complete: 9 rows and 2 columns are in the chart. Edit the chart with them.\n\nAuthor request:\nTitle it Rent',
  );
});
