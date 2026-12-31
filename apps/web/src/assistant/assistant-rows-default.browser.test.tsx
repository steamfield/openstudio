/** Follows personal defaults and chart choices from acceptance through actual model requests. */
import { importDelimited } from '@openstudio/core/document';
import { pendingTableProject } from '@openstudio/core/new-chart';
import {
  mapIn,
  pastedTable,
  STATE_VISITS,
  symbolMapOf,
} from '@openstudio/core/test/fixtures/symbol-map-tables';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { beforeAll, expect, it, onTestFinished } from 'vitest';
import { duplicateChart } from '../charts/library-actions';
import { BUILD, SEARCH_BOX, search } from '../opendata/find-data-search.test-support';
import { openStore } from '../store/open-store';
import { openSentOptions, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { assistantChart } from '../test/assistant-projects';
import {
  buildFindDataChart,
  findDataKeys,
  proposalAnswers,
  QUESTION,
  RESULT,
  renderFindDataSession,
  sendFindData,
  sendSessionFindData,
} from '../test/find-data';
import { cell, editCell } from '../test/grid';
import { MODEL_BASE, modelText, modelTools, stubCustomModel } from '../test/network/models';
import { stubOpenData } from '../test/opendata';
import { openedChartId, savedProject } from '../test/opened-chart-id';
import { renderStudio } from '../test/studio';
import { panel } from './assistant-panel.test-support';
import { buildTurnMessage } from './assistant-preview';
import { connectedSession, liveEditorDeps, TEST_MODEL } from './assistant-session.test-support';
import { openDataNetwork } from './find-data-panel.test-support';
import { planReady, queryNetwork } from './find-data-session.test-support';
import { forgetKey } from './keys/vault';
import { rowDefaults } from './row-default';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
const defaults = rowDefaults('["browser"]');
const label = 'Share rows for public OpenData charts';
const user = (content: string) => ({ role: 'user', content });

it('names the destination before confirming the default and leaves the open chart off', async () => {
  onTestFinished(() => forgetKey('custom'));
  const studio = await panel();
  const options = await openSentOptions(studio);
  const toggle = options.getByRole('switch', { name: label, exact: true });
  await expect.element(toggle).not.toBeChecked();
  await options.getByText(label, { exact: true }).click();
  await expect
    .element(
      options.getByText(
        'Share accepted public rows from future charts in this library with http://assistant.test/v1?',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(defaults.read()).toEqual({ temporary: false });
  await options.getByRole('button', { name: 'Confirm sharing' }).click();
  await expect.element(toggle).toBeChecked();
  await expect
    .element(options.getByRole('switch', { name: 'Share images for this chart' }))
    .not.toBeChecked();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('button', { name: 'What is sent: Rows off', exact: true }))
    .toBeVisible();
  expect(defaults.read()).toEqual({
    id: expect.any(String),
    destination: MODEL_BASE,
    temporary: false,
  });
});

it('initializes a new public chart once and keeps images, copies and exported projects private', async () => {
  await findDataKeys();
  defaults.write(MODEL_BASE);
  const { bodies } = stubCustomModel([...proposalAnswers(), () => modelText('Checked.')]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await studio.getByRole('button', { name: 'Use this data', exact: true }).click();
  await expect
    .element(
      studio.getByRole('button', { name: 'What is sent: Rows on for public data', exact: true }),
    )
    .toBeVisible();
  const options = await openSentOptions(studio);
  await expect
    .element(options.getByRole('switch', { name: 'Share images for this chart' }))
    .not.toBeChecked();
  await options.getByText(label, { exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(
      studio.getByRole('button', { name: 'What is sent: Rows on for public data', exact: true }),
    )
    .toBeVisible();
  const id = openedChartId();
  const { store, location } = await openStore();
  await expect.poll(async () => (await store.getAssistant(id))?.rowChoice).toBe('on');
  const saved = await store.getAssistant(id);
  expect([saved?.sendRows, saved?.sendImages, saved?.rowScope?.via]).toEqual([
    false,
    undefined,
    'public',
  ]);
  const project = await savedProject();
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByText('Checked.', { exact: true })).toBeVisible();
  expect(bodies.slice(3).map((body) => body.messages.at(-1))).toEqual([
    user(
      buildTurnMessage(project, true, QUESTION, { continuation: { rows: 9, columns: 2 } }, true)
        .text,
    ),
  ]);
  const copy = await duplicateChart(store, id, Date.now(), location);
  expect(await store.getAssistant(copy.id)).toBeNull();
  const stored = await store.get(id);
  expect(JSON.parse(stored?.body ?? '{}')).toEqual(project);
});

it('asks on an old draft and recomputes the confirmed choice after an edit, Undo, Redo and reopen', async () => {
  await findDataKeys();
  const { bodies } = stubCustomModel([...proposalAnswers(), () => modelText(), () => modelText()]);
  queryNetwork();
  const studio = await renderFindDataSession();
  const { session, editor } = studio.read();
  session.setRowDefault(true);
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(await session.useProposal()).toBe(true);
  expect([session.view().rowSharing.ask, session.view().sendRows]).toEqual([true, false]);
  const before = editor.commandDeps.getState().history.present;
  session.suggestCharts(QUESTION);
  await expect.poll(() => session.view().running).toBe(false);
  session.confirmRows();
  session.setSendImages(true);
  expect(
    editor.apply({
      name: 'data.setCells',
      input: { start: { row: 0, column: 'Rent' }, cells: [['49192']] },
    }),
  ).toBe(true);
  const permissions = () => [session.view().sendRows, session.view().sendImages];
  expect(permissions()).toEqual([false, false]);
  expect(editor.commandDeps.getState().history.past.map((step) => step.label)).toEqual([
    'Use OpenData data',
    'Edit Rent, row 1',
  ]);
  editor.undo();
  expect(permissions()).toEqual([true, true]);
  editor.redo();
  expect(permissions()).toEqual([false, false]);
  editor.undo();
  await editor.commandDeps.chart?.flush();
  await studio.reopen();
  const reopened = studio.read().session;
  expect([reopened.view().sendRows, reopened.view().sendImages]).toEqual([true, true]);
  reopened.suggestCharts(QUESTION);
  await expect.poll(() => reopened.view().running).toBe(false);
  expect(bodies.slice(3).map((body) => body.messages.at(-1))).toEqual(
    [false, true].map((rows) =>
      user(buildTurnMessage(before, rows, QUESTION, undefined, true).text),
    ),
  );
});

it('asks before sending legacy rows and suspends confirmed rows and images at a new endpoint', async () => {
  const harness = liveEditorDeps(assistantChart());
  const { bodies } = stubCustomModel([], { rest: () => modelText() });
  const session = await connectedSession(harness);
  const transcript = { entries: [{ id: '1', role: 'you' as const, text: 'Compare' }] };
  session.replaceRecord({ sendRows: true, transcript });
  expect([
    session.view().rowSharing.confirm,
    session.view().sendRows,
    session.view().transcript,
  ]).toEqual([true, false, transcript]);
  async function send() {
    session.send(QUESTION);
    await expect.poll(() => session.view().running).toBe(false);
  }
  await send();
  expect(harness.savedRecords.at(-1)?.sendRows).toBe(true);
  session.confirmRows();
  session.setSendImages(true);
  await send();
  await session.connect({
    provider: 'custom',
    baseUrl: `${MODEL_BASE}/other`,
    model: TEST_MODEL,
    remember: false,
  });
  expect([
    session.view().rowSharing.confirm,
    session.view().sendRows,
    session.view().sendImages,
  ]).toEqual([true, false, false]);
  await send();
  expect(bodies.map((body) => body.messages.at(-1))).toEqual(
    [false, true, false].map((rows) =>
      user(buildTurnMessage(harness.state().history.present, rows, QUESTION).text),
    ),
  );
});

it('drops a revoked permission before a later tool round and keeps the next request private', async () => {
  await findDataKeys();
  const hold = Promise.withResolvers<void>();
  const { bodies } = stubCustomModel([
    async () => {
      await hold.promise;
      return modelTools([
        { name: 'compute_rows', input: { transforms: [], columns: ['company'] } },
      ]);
    },
    () => modelText(),
  ]);
  const project = assistantChart();
  const studio = await renderFindDataSession({ flagged: false, project });
  const { session, editor } = studio.read();
  session.setSendRows(true);
  await editor.commandDeps.chart?.flush();
  await studio.reopen();
  const live = studio.read().session;
  live.send(QUESTION);
  try {
    await expect
      .poll(() => bodies.map((body) => body.messages.at(-1)))
      .toEqual([user(buildTurnMessage(project, true, QUESTION).text)]);
    const other = await openStore();
    await other.store.putAssistant(studio.id, {
      sendRows: false,
      rowChoice: 'off',
      transcript: { entries: [] },
    });
  } finally {
    hold.resolve();
  }
  await expect.poll(() => live.view().running).toBe(false);
  expect([live.view().sendRows, bodies.length]).toEqual([false, 1]);
  live.send('Next');
  await expect.poll(() => live.view().running).toBe(false);
  expect(bodies.slice(1).map((body) => body.messages.at(-1))).toEqual([
    user(buildTurnMessage(project, false, 'Next').text),
  ]);
});

it('rebinds an approved public extension and uses its new rows on Continue', async () => {
  await findDataKeys();
  const more = { ...RESULT, rows: RESULT.rows.slice(1) };
  let result = RESULT;
  stubOpenData({ '/v1/query': () => Response.json({ ...result, row_count: result.rows.length }) });
  const revise = () =>
    modelTools([{ name: 'revise_opendata', input: { question: 'Update rents' } }]);
  const { bodies } = stubCustomModel([
    ...proposalAnswers(),
    revise,
    ...proposalAnswers(),
    () => modelText(),
  ]);
  const studio = await renderFindDataSession();
  const { session, editor } = studio.read();
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(await session.useProposal()).toBe(true);
  session.setSendRows(true);
  session.setSendImages(true);
  result = more;
  session.send('Update rents');
  await planReady(studio);
  expect(await session.useProposal()).toBe(true);
  const current = editor.commandDeps.getState().history.present;
  expect([
    session.view().rowSharing.state,
    session.view().sendImages,
    current.source.length,
  ]).toEqual(['chart', false, 8]);
  const context = { continuation: { rows: 8, columns: 2 } };
  session.send('Update rents', context);
  await expect.poll(() => session.view().running).toBe(false);
  expect(bodies.slice(7).map((body) => body.messages.at(-1))).toEqual([
    user(buildTurnMessage(current, true, 'Update rents', context, true).text),
  ]);
});

it('suspends a chart grant on paste and restores it only when Undo brings back those rows', async () => {
  await findDataKeys();
  stubCustomModel([]);
  const project = assistantChart();
  const studio = await renderFindDataSession({ flagged: false, project });
  const { editor, session } = studio.read();
  session.setSendRows(true);
  const imported = importDelimited(
    dataTable([
      { year: 2023, company: 'Private', revenue: 901 },
      { year: 2024, company: 'Private', revenue: 902 },
    ]).csv,
    () => crypto.randomUUID(),
  );
  expect(
    await editor.importTable(imported, {
      mode: 'replace',
      mapping: { year: 'year', company: 'company', revenue: 'revenue' },
    }),
  ).toEqual({ ok: true, value: undefined });
  await expect.poll(() => studio.read().view.sendRows).toBe(false);
  expect(editor.commandDeps.getState().history.past).toEqual([{ project, label: 'Replace data' }]);
  editor.undo();
  await expect.poll(() => studio.read().view.sendRows).toBe(true);
  editor.redo();
  await expect.poll(() => studio.read().view.sendRows).toBe(false);
});

it('asks before sharing a waiting draft reopened through its find link', async () => {
  await findDataKeys();
  const { bodies } = stubCustomModel([...proposalAnswers(), () => modelText('Checked.')]);
  openDataNetwork();
  const studio = await renderStudio({ hash: '#/data', project: pendingTableProject('Housing') });
  const id = openedChartId();
  defaults.write(MODEL_BASE);
  const link = studio
    .getByRole('region', { name: 'Data search unavailable' })
    .getByRole('link', SEARCH_BOX);
  await expect.element(link).toHaveAttribute('href', `#/new/find?chart=${id}`);
  await link.click();
  await search(studio, QUESTION);
  await studio.getByRole('button', BUILD).click();
  await sendFindData(studio);
  await studio.getByRole('button', { name: 'Use this data', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'What is sent', exact: true });
  await expect
    .element(
      dialog.getByText('Share this chart’s current rows with http://assistant.test/v1?', {
        exact: true,
      }),
    )
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('button', { name: 'What is sent: Rows off', exact: true }))
    .toBeVisible();
  expect(openedChartId()).toBe(id);
  await expect.poll(async () => (await savedProject()).source.length).toBe(9);
  const project = await savedProject();
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByText('Checked.', { exact: true })).toBeVisible();
  expect(bodies.slice(3).map((body) => body.messages.at(-1))).toEqual([
    user(
      buildTurnMessage(project, false, QUESTION, { continuation: { rows: 9, columns: 2 } }, true)
        .text,
    ),
  ]);
});

it('keeps grid focus when a cell edit suspends inherited sharing', async () => {
  await findDataKeys();
  defaults.write(MODEL_BASE);
  stubCustomModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await studio.getByRole('button', { name: 'Use this data', exact: true }).click();
  await expect
    .element(
      studio.getByRole('button', { name: 'What is sent: Rows on for public data', exact: true }),
    )
    .toBeVisible();
  await editCell(studio, 'Rent', 1, '1234');
  await expect
    .element(studio.getByRole('button', { name: 'What is sent: Rows off', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('dialog', { name: 'What is sent', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(cell(studio, 'Rent', 1)).toHaveFocus();
});

const readCode = { column: 'Code', type: 'text' } as const;
const changeType = () => modelTools([{ name: 'data_setColumnType', input: readCode }]);
const readLabel = 'Read Code as text';

async function sharingTable() {
  await findDataKeys();
  const project = pastedProject(
    dataTable([
      { State: 'Illinois', Code: 123 },
      { State: 'Iowa', Code: 456 },
    ]),
  );
  const studio = await renderFindDataSession({ flagged: false, project });
  const { session, editor } = studio.read();
  session.setSendRows(true);
  session.setSendImages(true);
  await editor.commandDeps.chart?.flush();
  await studio.reopen();
  return { ...studio, ...studio.read() };
}

it('keeps rows and images through the reply’s own type change and a later Send', async () => {
  const { bodies } = stubCustomModel([
    changeType,
    () => modelText('Changed.'),
    () => modelText('Checked.'),
  ]);
  const studio = await sharingTable();
  const { session, editor, project } = studio;
  session.send('Read Code as text');
  await expect.poll(() => session.view().running).toBe(false);
  expect(session.view().transcript.entries.at(-1)).toMatchObject({
    status: 'done',
    text: 'Changed.',
    changes: [{ operation: 'data.setColumnType', label: readLabel }],
  });
  const { past, present } = editor.commandDeps.getState().history;
  expect(past).toEqual([{ label: 'Assistant: Read Code as text', project }]);
  expect(present.source.map((row) => row.Code)).toEqual(['123', '456']);
  await expect
    .element(
      studio.getByRole('button', { name: 'What is sent: Rows on for this chart', exact: true }),
    )
    .toBeVisible();
  expect(session.view().sendImages).toBe(true);
  // The next request must still pass the stored choice check after a fresh session.
  await editor.commandDeps.chart?.flush();
  await studio.reopen();
  const next = studio.read().session;
  next.send('Check codes');
  await expect.poll(() => next.view().running).toBe(false);
  expect(next.view().sendImages).toBe(true);
  expect(bodies.map((body) => body.messages.at(-1))).toEqual([
    user(buildTurnMessage(project, true, readLabel).text),
    { role: 'tool', tool_call_id: 'call-0', content: readLabel },
    user(buildTurnMessage(present, true, 'Check codes').text),
  ]);
});

it('suspends sharing when the author changes a column type during a reply', async () => {
  const hold = Promise.withResolvers<void>();
  const { bodies } = stubCustomModel([
    async () => {
      await hold.promise;
      return changeType();
    },
  ]);
  const { session, editor, project } = await sharingTable();
  session.send('Check codes');
  try {
    await expect
      .poll(() => bodies.map((body) => body.messages.at(-1)))
      .toEqual([user(buildTurnMessage(project, true, 'Check codes').text)]);
    expect(editor.apply({ name: 'data.setColumnType', input: readCode })).toBe(true);
    await expect
      .poll(() => [session.view().sendRows, session.view().sendImages])
      .toEqual([false, false]);
  } finally {
    hold.resolve();
  }
  await expect.poll(() => session.view().running).toBe(false);
  expect(session.view().transcript.entries.at(-1)).toMatchObject({
    status: 'stopped',
    changes: [],
  });
  expect([session.view().sendRows, session.view().sendImages]).toEqual([false, false]);
  expect(editor.commandDeps.getState().history.past).toEqual([{ label: readLabel, project }]);
  expect(bodies.map((body) => body.messages.at(-1))).toEqual([
    user(buildTurnMessage(project, true, 'Check codes').text),
  ]);
});

it('restores the approved source on Undo of a reply and shares it on the next Send', async () => {
  const { bodies } = stubCustomModel([
    changeType,
    () => modelText('Changed.'),
    () => modelText('Checked.'),
  ]);
  const { session, editor, project } = await sharingTable();
  session.send(readLabel);
  await expect.poll(() => session.view().running).toBe(false);
  expect(editor.commandDeps.getState().history.present.source.map((row) => row.Code)).toEqual([
    '123',
    '456',
  ]);
  editor.undo();
  await expect
    .poll(() => [session.view().sendRows, session.view().sendImages])
    .toEqual([true, true]);
  expect(editor.commandDeps.getState().history.present).toEqual(project);
  session.send('Check codes');
  await expect.poll(() => session.view().running).toBe(false);
  // The model still sees the reply that made the edit, so it is told the edit was undone.
  const request = 'Check codes\n\nCurrent edit status by earlier request:\n1. Undone';
  expect(bodies.slice(2).map((body) => body.messages.at(-1))).toEqual([
    user(buildTurnMessage(project, true, request).text),
  ]);
});

it('honors a second tab’s revocation even when the reply changes the source', async () => {
  const hold = Promise.withResolvers<void>();
  const { bodies } = stubCustomModel([
    async () => {
      await hold.promise;
      return changeType();
    },
    () => modelText('Changed.'),
  ]);
  const { session, editor, project, store, id } = await sharingTable();
  session.send(readLabel);
  try {
    await expect
      .poll(() => bodies.map((body) => body.messages.at(-1)))
      .toEqual([user(buildTurnMessage(project, true, readLabel).text)]);
    await store.putAssistant(id, {
      sendRows: false,
      rowChoice: 'off',
      transcript: { entries: [] },
    });
  } finally {
    hold.resolve();
  }
  await expect.poll(() => session.view().running).toBe(false);
  expect(session.view().transcript.entries.at(-1)).toMatchObject({
    status: 'stopped',
    changes: [{ operation: 'data.setColumnType', label: readLabel }],
  });
  expect([session.view().sendRows, session.view().sendImages]).toEqual([false, false]);
  expect(bodies.map((body) => body.messages.at(-1))).toEqual([
    user(buildTurnMessage(project, true, readLabel).text),
  ]);
  await editor.commandDeps.chart?.flush();
  const saved = await store.getAssistant(id);
  expect([saved?.rowChoice, saved?.rowScope, saved?.imageScope]).toEqual([
    'off',
    undefined,
    undefined,
  ]);
});

it('keeps the inherited permission when a continuation renames an existing column', async () => {
  await findDataKeys();
  defaults.write(MODEL_BASE);
  const { bodies } = stubCustomModel([
    ...proposalAnswers(),
    () =>
      modelTools([{ name: 'data_renameColumn', input: { column: 'Rent', name: 'Monthly rent' } }]),
    () => modelText('Renamed.'),
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await studio.getByRole('button', { name: 'Use this data', exact: true }).click();
  const status = studio.getByRole('button', {
    name: 'What is sent: Rows on for public data',
    exact: true,
  });
  await expect.element(status).toBeVisible();
  await expect.poll(async () => (await savedProject()).source.length).toBe(9);
  const project = await savedProject();
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log').getByText('Renamed.', { exact: true }))
    .toBeVisible();
  await expect.element(status).toBeVisible();
  expect(bodies.slice(3).map((body) => body.messages.at(-1))).toEqual([
    user(
      buildTurnMessage(project, true, QUESTION, { continuation: { rows: 9, columns: 2 } }, true)
        .text,
    ),
    { role: 'tool', tool_call_id: 'call-0', content: 'Rename Rent to Monthly rent' },
  ]);
});

it.each(['author', 'assistant'])(
  'keeps shared map rows when the %s filters the symbols',
  async (who) => {
    const project = symbolMapOf(pastedTable(STATE_VISITS));
    const harness = liveEditorDeps(project);
    const input = { column: 'State', value: 'Texas' };
    const { bodies } = stubCustomModel([
      () => modelTools([{ name: 'data_setFilter', input }]),
      () => modelText('Filtered.'),
    ]);
    const session = await connectedSession(harness);
    session.setSendRows(true);
    expect(session.view().sendRows).toBe(true);
    if (who === 'author') {
      expect(harness.commands.apply({ name: 'data.setFilter', input })).toBe(true);
      session.editorChanged();
    } else {
      session.send('Keep Texas');
      await expect.poll(() => session.view().running).toBe(false);
      expect(session.view().transcript.entries.at(-1)).toMatchObject({
        status: 'done',
        text: 'Filtered.',
      });
      expect(bodies).toHaveLength(2);
    }
    const { present, past } = harness.state().history;
    expect(mapIn(present).points?.data.map((row) => row.State)).toEqual(['Texas']);
    expect(past.map((step) => step.label)).toEqual([
      who === 'author' ? 'Filter to State Texas' : 'Assistant: Filter to State Texas',
    ]);
    expect(session.view().sendRows).toBe(true);
  },
);
