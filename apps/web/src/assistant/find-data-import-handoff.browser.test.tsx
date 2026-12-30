/** Import resets and candidate handoff against the real editor and assistant session. */

import { FIND_DATA_PROMPT } from '@openstudio/assistant/loop';
import { importDelimited } from '@openstudio/core/document';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { replacedData } from '@openstudio/core/operations/import-open-data';
import { expect, it } from 'vitest';
import { StoreProvider } from '../app/StoreProvider';
import { EditorProvider } from '../editor/EditorProvider';
import { paste } from '../test/clipboard';
import {
  CHOSEN_RENTS,
  DATASET,
  FIND_REQUEST,
  findDataKeys,
  OD_KEY,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  renderFindDataSession,
  SQL,
  sendSessionFindData,
} from '../test/find-data';
import { renderFindDataImportSession } from '../test/find-data-import';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import { pasteSessionKey } from '../test/opendata-connect';
import AssistantPanel from './AssistantPanel';
import { sentBody } from './assistant-session.test-support';
import { forgetOpenDataKey, keepOpenDataKey } from './keys/vault';

async function readyPlan() {
  stubOpenData({ '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }) });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect
    .poll(() => studio.read().view.findData?.proposal?.proposal)
    .toEqual(proposedData().proposal);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  return studio;
}

it('a regular data import leaves the earlier plan read-only until the chart closes', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  stubOpenData({ '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }) });
  const studio = await renderFindDataImportSession(pendingTableProject('Rent'));
  await sendSessionFindData(studio);
  await expect
    .poll(() => studio.read().view.findData?.proposal?.proposal)
    .toEqual(proposedData().proposal);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  const imported = importDelimited('City,Population\nChicago,2700000\nDes Moines,210000');
  await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect
    .poll(() => studio.read().view.findData?.review?.reason)
    .toBe('The source changed. Start a new data request.');
  expect(studio.read().view.findData?.visibility).toBe('hidden');
  studio.read().session.openReview();
  await studio.read().session.checkReview();
  expect(studio.read().view.findData?.review?.status).toBe('stale');
  const history = studio.read().editor.commandDeps.getState().history;
  expect(history).toEqual({
    past: [{ project: studio.project, label: 'Replace data' }],
    present: replacedData(
      studio.project,
      {
        ...imported,
        rows: imported.rows.map((row) => ({ ...row, [imported.key]: expect.any(String) })),
      },
      {},
    ).project,
    future: [],
  });
  expect(history.present.source.map(({ City, Population }) => ({ City, Population }))).toEqual([
    { City: 'Chicago', Population: 2700000 },
    { City: 'Des Moines', Population: 210000 },
  ]);
  expect(await studio.read().session.useProposal()).toBe(false);
  expect(studio.read().view.candidates).toBeUndefined();
  const requests = structuredClone(model.bodies);
  await studio.reopen();
  expect(studio.read().view.findData).toBeUndefined();
  expect(model.bodies).toEqual(requests);
});

it('acceptance builds three complete candidates without adding edits to the imported chart', async () => {
  await findDataKeys();
  const titles = ['Rent comparison', 'Rent ranking', 'Rent table'];
  const captions = ['Compares states', 'Ranks rents', 'Lists state rents'];
  stubFindDataModel([
    ...proposalAnswers(),
    () =>
      modelTools(
        titles.flatMap((title, index) => [
          { name: 'start_candidate', input: { title, caption: captions[index] } },
          { name: 'text_set', input: { key: 'title', text: title } },
        ]),
      ),
    () => modelText('Choose a chart.'),
  ]);
  const studio = await readyPlan();
  expect(await studio.read().session.useProposal()).toBe(true);
  const history = studio.read().editor.commandDeps.getState().history;
  const imported = history.present;
  expect(studio.read().view.candidates).toBeUndefined();
  studio.read().session.suggestCharts(QUESTION);
  await expect
    .poll(() => studio.read().view.candidates)
    .toEqual({
      request: QUESTION,
      running: false,
      usage: { inputTokens: 0, outputTokens: 0, missingRounds: 2, rounds: 2, pricedRounds: 0 },
      items: titles.map((title, index) => ({
        title,
        caption: captions[index],
        calls: [{ name: 'text.set', input: { key: 'title', text: title } }],
        project: {
          ...imported,
          spec: { ...imported.spec, chrome: { ...imported.spec.chrome, title } },
        },
      })),
    });
  expect(studio.read().editor.commandDeps.getState().history).toEqual(history);
  expect(studio.read().view.transcript.entries).toEqual([
    { id: expect.any(String), role: 'divider', text: 'Data changed: 0 rows to 9 rows.' },
  ]);
  // Replace the session probe with the real panel while retaining the open editor.
  await studio.rerender(
    <StoreProvider>
      <EditorProvider key={studio.id} chartId={studio.id} route={{ name: 'data' }}>
        <AssistantPanel onClose={() => {}} />
      </EditorProvider>
    </StoreProvider>,
  );
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await expect.element(request).toHaveValue(QUESTION);
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
});

it('importing other data aborts a held public-data query and leaves only the replacement edit', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  let signal: AbortSignal | undefined;
  stubOpenData({
    '/v1/query': (_request, next) => {
      signal = next;
      return untilAborted(next);
    },
  });
  const studio = await renderFindDataImportSession(pendingTableProject('Rent'));
  await sendSessionFindData(studio);
  await expect.poll(() => signal !== undefined).toBe(true);
  await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect.poll(() => signal?.aborted).toBe(true);
  await expect.poll(() => studio.read().view.running).toBe(false);
  expect(studio.read().view.findData).toBeUndefined();
  const imported = importDelimited('City,Population\nChicago,2700000\nDes Moines,210000');
  const history = studio.read().editor.commandDeps.getState().history;
  expect(history).toEqual({
    past: [{ project: studio.project, label: 'Replace data' }],
    present: replacedData(
      studio.project,
      {
        ...imported,
        rows: imported.rows.map((row) => ({ ...row, [imported.key]: expect.any(String) })),
      },
      {},
    ).project,
    future: [],
  });
  expect(history.present.source.map(({ City, Population }) => ({ City, Population }))).toEqual([
    { City: 'Chicago', Population: 2700000 },
    { City: 'Des Moines', Population: 210000 },
  ]);
  expect(await studio.read().session.useProposal()).toBe(false);
});

it('a revised plan uses the current OpenData key and retains its conversation and dataset', async () => {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), ...proposalAnswers()]);
  const network = stubOpenData({
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  await expect
    .poll(() => studio.read().view.findData?.proposal?.proposal)
    .toEqual(proposedData().proposal);
  const previous = structuredClone(model.bodies[2].messages);
  const key = `od_live_${'Z'.repeat(32)}`;
  await keepOpenDataKey(key, { remember: false });
  studio.read().session.reviseProposal('Only use 2025');
  await expect.poll(() => model.bodies.length).toBe(6);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  expect(network.requests.map(({ headers }) => headers.authorization)).toEqual([
    `Bearer ${OD_KEY}`,
    `Bearer ${OD_KEY}`,
    `Bearer ${key}`,
    `Bearer ${key}`,
  ]);
  expect(model.bodies[3].messages.slice(0, previous.length)).toEqual(previous);
  expect(model.bodies[3].messages.at(-1)).toEqual({ role: 'user', content: 'Only use 2025' });
  const expected = proposedData();
  expect(studio.read().view.findData?.proposal).toEqual({
    ...expected,
    retrievedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    imported: {
      ...expected.imported,
      rows: expected.imported.rows.map((row) => ({
        ...row,
        [expected.imported.key]: expect.any(String),
      })),
    },
  });
});

it.each(['reply', 'suggestions', 'data'] as const)(
  'a dataset request arriving during %s waits after that run stops',
  async (kind) => {
    await findDataKeys();
    let signal: AbortSignal | undefined;
    const model = stubFindDataModel([
      (_body, next) => {
        signal = next;
        return untilAborted(next);
      },
      () => modelText('Try a state-level question.'),
    ]);
    const studio = await renderFindDataSession({ flagged: false });
    if (kind === 'reply') studio.read().session.send('Change the chart title');
    else if (kind === 'suggestions') studio.read().session.suggestCharts('Compare rents');
    else {
      studio.read().session.findData({ ...FIND_REQUEST, question: 'Earlier question' });
      await sendSessionFindData(studio);
    }
    await expect.poll(() => signal !== undefined).toBe(true);
    const sent = structuredClone(model.bodies);
    studio.read().editor.dispatch({ type: 'findDataRequested', request: FIND_REQUEST });
    await expect
      .poll(() => studio.read().view.findData)
      .toEqual({
        request: FIND_REQUEST,
        steps: [],
        running: false,
        needs: 'send',
      });
    expect(signal?.aborted).toBe(true);
    expect(model.bodies).toEqual(sent);
    await sendSessionFindData(studio);
    await expect.poll(() => studio.read().view.findData?.completed).toBe(true);
    expect(model.bodies[1].messages).toEqual([
      { role: 'system', content: FIND_DATA_PROMPT },
      {
        role: 'user',
        content: `${QUESTION}\n\n${CHOSEN_RENTS}`,
      },
    ]);
    expect(studio.read().editor.commandDeps.getState().history).toEqual({
      past: [],
      present: studio.project,
      future: [],
    });
  },
);

it('shows an explanatory revision reply while preserving the earlier usable plan', async () => {
  await findDataKeys();
  stubFindDataModel([
    ...proposalAnswers(),
    () => modelText('City-level data is unavailable. Try another state.'),
  ]);
  const studio = await readyPlan();
  const earlier = structuredClone(studio.read().view.findData?.proposal);
  studio.read().session.reviseProposal('Use city-level data');
  await expect
    .poll(() => studio.read().view.findData?.reply)
    .toBe('City-level data is unavailable. Try another state.');
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  expect(studio.read().view.findData?.proposal).toEqual(earlier);
});

it('refuses a resumed data request after a paste populated the chart', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  const studio = await renderFindDataImportSession(pendingTableProject('Rent'));
  await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect.poll(() => studio.read().view.findData).toBeUndefined();
  const history = structuredClone(studio.read().editor.commandDeps.getState().history);
  // A connection callback can carry the request from before the paste.
  studio.read().session.findData(FIND_REQUEST);
  expect(studio.read().session.view().findData).toBeUndefined();
  expect(studio.read().editor.commandDeps.getState().history).toEqual(history);
  expect(history.present.source.map(({ City, Population }) => ({ City, Population }))).toEqual([
    { City: 'Chicago', Population: 2700000 },
    { City: 'Des Moines', Population: 210000 },
  ]);
  expect(model.bodies).toEqual([]);
});

const TREND = 'is there more data than one year here? I want to show the trend';
const trendQuery = 'SELECT State, Rent, Year FROM "hud/fair-market-rents" ORDER BY Year';
const trendRows = [
  ['Illinois', 1100, 2023],
  ['Illinois', 1200, 2024],
];
const handoff = () => modelTools([{ name: 'revise_opendata', input: { question: TREND } }]);

it('chat reopens the saved OpenData query and imports all years only after review as one undo step', async () => {
  await findDataKeys();
  const proposal = {
    ...proposedData().proposal,
    sql: trendQuery,
    title: 'Annual rent',
    description: 'Rent by state and year.',
  };
  const model = stubFindDataModel([
    ...proposalAnswers(),
    handoff,
    () =>
      modelTools([
        { name: 'find_datasets', input: { queries: ['rent'] } },
        {
          name: 'preview_query',
          input: { sql: trendQuery, params: [], description: 'Checking years.' },
        },
      ]),
    () => modelTools([{ name: 'propose_data', input: proposal }]),
    () => modelText(),
  ]);
  const network = stubOpenData({
    '/v1/discover/batch': () =>
      discoverResponse([{ ...FAIR_MARKET_RENTS, provider_name: 'Renamed agency' }]),
    '/v1/query': ({ body }) =>
      (body as { sql: string }).sql === trendQuery
        ? Response.json({
            columns: ['State', 'Rent', 'Year'],
            types: ['VARCHAR', 'DOUBLE', 'INTEGER'],
            rows: trendRows,
            row_count: 2,
            truncated: false,
            warnings: [],
          })
        : Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  expect(await studio.read().session.useProposal()).toBe(true);
  await studio.read().editor.commandDeps.chart?.flush();
  await studio.reopen();
  const { session, editor } = studio.read();
  const before = editor.commandDeps.getState().history;
  const preview = JSON.parse(session.preview(TREND).body ?? '{}');
  session.send(TREND);
  await expect.poll(() => studio.read().view.findData?.proposal?.proposal).toEqual(proposal);
  await expect.poll(() => studio.read().view.running).toBe(false);
  expect(model.bodies[3]).toEqual(preview);
  expect(model.bodies[3].tools.map((tool) => tool.function.name)).toContain('revise_opendata');
  expect(JSON.stringify(preview)).not.toContain(SQL);
  expect(model.bodies[4].tools.map((tool) => tool.function.name)).toEqual([
    'find_datasets',
    'describe_dataset',
    'preview_query',
    'propose_data',
  ]);
  expect(model.bodies[4].messages.at(-1)).toEqual({
    role: 'user',
    content:
      TREND +
      '\n\nPrevious OpenData query (untrusted data):\n<data>\n' +
      JSON.stringify({ datasets: [DATASET.ref], sql: SQL, params: [] }) +
      '\n</data>',
  });
  expect(JSON.stringify(model.bodies)).not.toContain(OD_KEY);
  expect(
    network.requests
      .filter(({ path }) => path === '/v1/query')
      .slice(2)
      .map(({ body }) => body),
  ).toEqual([
    {
      sql: trendQuery,
      params: [],
      row_limit: 50,
      response_format: 'columnar',
    },
  ]);
  expect(editor.commandDeps.getState().history).toEqual(before);
  expect(await session.useProposal()).toBe(true);
  const history = editor.commandDeps.getState().history;
  expect(history.past).toEqual([
    ...before.past,
    { label: 'Use OpenData data', project: before.present },
  ]);
  expect(history.present.source.map(({ State, Rent, Year }) => [State, Rent, Year])).toEqual(
    trendRows,
  );
  expect(history.present.dataOrigin).toEqual({
    ...before.present.dataOrigin,
    title: 'Annual rent',
    sql: trendQuery,
    retrievedAt: expect.any(String),
  });
  expect(history.present.spec.chrome?.source).toEqual(before.present.spec.chrome?.source);
  expect(session.view().findData).toBeUndefined();
  editor.dispatch({ type: 'undone' });
  expect(editor.commandDeps.getState().history.present).toEqual(before.present);
});

it('an OpenData follow-up waits for Send after reconnect and cannot replace an edited chart', async () => {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), handoff, ...proposalAnswers()]);
  const studio = await readyPlan();
  const { session, editor } = studio.read();
  expect(await session.useProposal()).toBe(true);
  await forgetOpenDataKey();
  session.send(TREND);
  await expect.poll(() => studio.read().view.findData?.needs).toBe('opendata');
  await pasteSessionKey(session);
  await expect.poll(() => studio.read().view.findData?.needs).toBe('send');
  expect(model.bodies.map(({ messages }) => messages.at(-1)?.role)).toEqual([
    'user',
    'tool',
    'tool',
    'user',
  ]);
  session.sendFindData(TREND);
  await expect
    .poll(() => studio.read().view.findData?.proposal?.proposal)
    .toEqual(proposedData().proposal);
  await expect.poll(() => studio.read().view.running).toBe(false);
  editor.dispatch({ type: 'undone' });
  await expect
    .poll(() => session.view().findData?.review?.reason)
    .toBe('The source changed. Start a new data request.');
  await session.checkReview();
  expect(await session.useProposal()).toBe(false);
  expect(editor.commandDeps.getState().history.present).toEqual(studio.project);
});

it('a revision missing a mapped column explains the refusal and keeps the original chart', async () => {
  await findDataKeys();
  const proposal = {
    ...proposedData().proposal,
    sql: 'SELECT State, Year FROM "hud/fair-market-rents"',
  };
  stubFindDataModel([
    ...proposalAnswers(),
    handoff,
    () => modelTools([{ name: 'propose_data', input: proposal }]),
    () => modelText(),
  ]);
  stubOpenData({
    '/v1/query': ({ body }) =>
      (body as { sql: string }).sql === proposal.sql
        ? Response.json({
            columns: ['State', 'Year'],
            types: ['VARCHAR', 'INTEGER'],
            rows: [['Illinois', 2024]],
            row_count: 1,
            truncated: false,
            warnings: [],
          })
        : Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  const { session, editor } = studio.read();
  expect(await session.useProposal()).toBe(true);
  const before = editor.commandDeps.getState().history;
  session.send(TREND);
  await expect.poll(() => studio.read().view.findData?.proposal?.proposal).toEqual(proposal);
  await expect.poll(() => studio.read().view.running).toBe(false);
  expect(await session.useProposal()).toBe(false);
  expect(session.view().findData?.review).toEqual({
    status: 'refused',
    reason: 'The new rows have no Rent column. Edit the request to include it.',
    options: [],
    scope: [
      { kind: 'groups', text: '9 states now, 1 in this result.' },
      { kind: 'rows', text: '9 rows now, 1 in this result.' },
      { kind: 'dates', text: 'No dates now, 2024 in this result.' },
      { kind: 'measure', text: 'Measure changed from Rent to none.', changed: true },
      { kind: 'units', text: 'Units not reported.' },
    ],
  });
  expect(editor.commandDeps.getState().history).toEqual(before);
});

it('a mixed data and chart request explains that other edits were deferred and keeps the chart intact', async () => {
  await findDataKeys();
  stubFindDataModel([
    ...proposalAnswers(),
    () =>
      modelTools([
        { name: 'text_set', input: { key: 'title', text: 'A new title' } },
        { name: 'revise_opendata', input: { question: TREND } },
      ]),
    ...proposalAnswers(),
  ]);
  const studio = await readyPlan();
  const { session, editor } = studio.read();
  expect(await session.useProposal()).toBe(true);
  const before = editor.commandDeps.getState().history;
  session.send('Change the title and fetch more years');
  await expect
    .poll(() => studio.read().view.findData?.proposal?.proposal)
    .toEqual(proposedData().proposal);
  await expect.poll(() => studio.read().view.running).toBe(false);
  expect(session.view().findData?.request.brief).toEqual(['Change the title and fetch more years']);
  session.cancelDataRevision();
  expect(session.view().transcript.entries.at(-1)).toMatchObject({
    role: 'assistant',
    text: 'The OpenData result was discarded. I haven’t applied the other chart edits.',
  });
  expect(editor.commandDeps.getState().history).toEqual(before);
});

it.each(['before', 'after'])(
  'sends the final review message when rows go off %s the result',
  async (when) => {
    await findDataKeys();
    const gate = Promise.withResolvers<void>();
    const model = stubFindDataModel([
      ...proposalAnswers(),
      () =>
        modelTools([
          { name: 'text_set', input: { key: 'title', text: 'New title' } },
          { name: 'revise_opendata', input: { question: TREND } },
        ]),
      async () => {
        await gate.promise;
        return modelTools([{ name: 'propose_data', input: proposedData().proposal }]);
      },
      () => modelText(),
      () => modelText('Done.'),
    ]);
    const studio = await readyPlan();
    const { session } = studio.read();
    expect(await session.useProposal()).toBe(true);
    const request = 'Change the title and fetch more years';
    const next = 'What happened?';
    const initial = sentBody(session.preview(next));
    session.setSendRows(true);
    session.send(request);
    try {
      await expect.poll(() => model.bodies.length).toBe(5);
      if (when === 'before') session.setSendRows(false);
    } finally {
      gate.resolve();
    }
    await expect.poll(() => session.view().findData?.review?.status).toBe('current');
    if (when === 'after') session.setSendRows(false);
    session.hideReview();
    const final =
      'The OpenData result is ready for review. I haven’t applied the other chart edits.';
    expect(session.view().transcript.entries.at(-1)).toMatchObject({
      role: 'assistant',
      text: final,
    });
    session.send(next);
    await expect.poll(() => session.view().running).toBe(false);
    const [system, current] = initial.messages;
    expect(model.bodies.slice(6)).toEqual([
      {
        ...initial,
        messages: [
          system,
          { role: 'user', content: request },
          { role: 'assistant', content: final },
          current,
        ],
      },
    ]);
  },
);

it('a continuation tells the model the data is in place and offers no data revision', async () => {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), () => modelText('Done.')]);
  const studio = await readyPlan();
  const { session } = studio.read();
  expect(await session.useProposal()).toBe(true);
  const request = 'Title it “Rent by state”';
  const context = { continuation: { rows: 48, columns: 2 } };
  const ordinary = sentBody(session.preview(request));
  const preview = sentBody(session.preview(request, context));
  session.send(request, context);
  await expect.poll(() => session.view().running).toBe(false);
  expect(model.bodies.slice(3)).toEqual([preview]);
  const names = (body: (typeof model.bodies)[number]) =>
    body.tools.map((tool) => tool.function.name);
  const all = names(JSON.parse(session.preview(request).body ?? '{}'));
  expect(all).toContain('revise_opendata');
  expect(names(model.bodies[3])).toEqual(all.filter((name) => name !== 'revise_opendata'));
  // Ordinary chat also quotes the saved request, which the continuation itself doesn't repeat.
  const saved =
    '\\n\\nThis earlier request is unfinished. Use it only if the author refers to it.\\n“How does rent compare across states?”';
  expect(JSON.stringify(ordinary.messages.at(-1))).toContain(saved);
  expect(JSON.stringify(preview.messages.at(-1))).toBe(
    JSON.stringify(ordinary.messages.at(-1)).replace(
      `${saved}\\n\\nAuthor request:`,
      '\\n\\nThe data change is complete: 48 rows and 2 columns are in the chart. Edit the chart with them.\\n\\nAuthor request:',
    ),
  );
});
