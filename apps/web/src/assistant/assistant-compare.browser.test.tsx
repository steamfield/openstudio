/** Checks the host answer, local-only transcript and provider history in the editor. */

import { sseResponse } from '@openstudio/assistant/test/sse';
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { parseAssistantRecord } from '@openstudio/library/assistant-record';
import { afterEach, beforeAll, expect, it } from 'vitest';
import {
  connectEndpoint,
  openSentOptions,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { paste } from '../test/clipboard';
import { goToStep } from '../test/data-step';
import { accountsServer } from '../test/local-server';
import { modelText, modelTools, stubCustomModel } from '../test/network/models';
import { enableAssistant } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';
import { delta } from './assistant-panel.test-support';
import { type AssistantSession, createAssistantSession } from './assistant-session';
import {
  connectedSession,
  liveEditorDeps,
  registerSessionCleanup,
  sentBody,
} from './assistant-session.test-support';
import { forgetKey } from './keys/vault';
import { createOrganizationTransport } from './organization';
import { CHAT, send } from './organization.test-support';

afterEach(() => forgetKey('custom'));
beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
const rows = [
  { Region: 'North', 2023: 80, 2024: 100 },
  { Region: 'South', 2023: 100, 2024: 90 },
  { Region: 'East', 2023: 40, 2024: 60 },
  { Region: 'West', 2023: 0, 2024: 12 },
];
const chart = newProject(tableSpec(rows));
const input = {
  shape: 'wide',
  label: 'Region',
  start: '2023',
  end: '2024',
  measure: 'percent',
  ranking: 'largestGain',
} as const;
const tool = { name: 'compare_values', input };
const ask = 'Who gained the most?';
const answer = 'East had the largest percentage gain at +50%.';
const local = 'Calculated in this browser. The comparison was not sent to the model.';
const marker = {
  role: 'assistant',
  id: expect.any(String),
  text: '',
  status: 'done',
  comparison: 'local',
  changes: [],
};
const compare = () => modelTools([tool]);
const speculative = async () =>
  sseResponse([delta('West gained the most.'), await compare().text()]);
const mixed = () => modelTools([{ ...tool, input: { ...input, forEdit: true } }]);

async function settled(session: AssistantSession) {
  await expect.poll(() => session.view().running).toBe(false);
  return session.view().transcript.entries.findLast((e) => e.role === 'assistant');
}

it('replaces streamed speculation with one local table and removes it on New conversation', async () => {
  const { bodies } = stubCustomModel([speculative]);
  const studio = await renderStudio({ project: chart });
  await connectEndpoint(studio);
  await send(studio, ask);
  const log = studio.getByRole('log');
  const table = log.getByRole('table', { name: 'Region from 2023 to 2024.' });
  await expect.element(table).toBeVisible();
  expect(
    table
      .getByRole('rowheader')
      .elements()
      .map((e) => e.textContent),
  ).toEqual(['North', 'South', 'East', 'West']);
  expect(
    table
      .getByRole('columnheader')
      .elements()
      .map((e) => e.textContent),
  ).toEqual(['Region', 'Absolute', 'Percentage']);
  expect(log.element().textContent).toBe(
    ask +
      answer +
      'Region from 2023 to 2024.RegionAbsolutePercentageNorth+20+25%South−10−10%East+20+50%West+12Undefined because 2023 is zero.' +
      local,
  );
  expect(bodies).toHaveLength(1);
  await studio.getByRole('button', { name: 'Assistant options' }).click();
  await studio.getByRole('menuitem', { name: 'New conversation' }).click();
  await expect.element(table).not.toBeInTheDocument();
});

it('compares editable fields without any provider call', async () => {
  const { bodies } = stubCustomModel([]);
  const studio = await renderStudio({ project: chart });
  await connectEndpoint(studio);
  await studio.getByRole('button', { name: 'Compare values', exact: true }).click();
  await studio.getByRole('button', { name: 'Percentage Measure', exact: true }).click();
  await studio.getByRole('option', { name: 'Absolute', exact: true }).click();
  await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
  const log = studio.getByRole('log');
  await expect
    .element(
      log.getByText('East and North tied for the largest absolute gain at +20.', { exact: true }),
    )
    .toBeVisible();
  await expect.element(log.getByText(local, { exact: true })).toBeVisible();
  expect(bodies).toEqual([]);
});

it('starts from the time column of a long table', async () => {
  const { bodies } = stubCustomModel([]);
  const project = newProject(
    tableSpec(
      rows.flatMap((row) => [
        { Date: '2023-01-01', Region: row.Region, Sales: row[2023] },
        { Date: '2024-01-01', Region: row.Region, Sales: row[2024] },
      ]),
    ),
  );
  const studio = await renderStudio({ project });
  await connectEndpoint(studio);
  await studio.getByRole('button', { name: 'Compare values', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'One time column Layout', exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
  const log = studio.getByRole('log');
  await expect
    .element(
      log.getByRole('table', {
        name: 'Sales by Region (Date) from 2023-01-01 to 2024-01-01.',
      }),
    )
    .toBeVisible();
  await expect.element(log.getByText(answer, { exact: true })).toBeVisible();
  expect(bodies).toEqual([]);
});

it('keeps only a marker through reload and excludes local values from the next request', async () => {
  const { bodies } = stubCustomModel([speculative, () => modelText('Ready.')]);
  const harness = liveEditorDeps(chart);
  const session = await connectedSession(harness);
  const before = structuredClone(harness.state().history);
  const initial = sentBody(session.preview(ask));
  session.send(ask);
  const entry = await settled(session);
  expect(entry).toEqual(marker);
  expect(session.view().comparisons?.get(entry?.id ?? '')?.conclusion).toBe(answer);
  expect(harness.state().history).toEqual(before);
  const saved = parseAssistantRecord(harness.savedRecords.at(-1));
  expect(saved).toEqual({
    sendRows: false,
    transcript: { entries: [{ id: expect.any(String), role: 'you', text: ask }, marker] },
  });
  session.send(ask);
  await settled(session);
  expect(bodies).toEqual([
    initial,
    {
      ...initial,
      messages: [
        ...initial.messages,
        { role: 'assistant', content: 'Calculated locally.' },
        initial.messages[1],
      ],
    },
  ]);
  session.replaceRecord(saved);
  expect(session.view().comparisons).toBeUndefined();
  expect(session.view().transcript).toEqual(saved.transcript);
  expect(sentBody(session.preview(ask))).toEqual(initial);
  session.compare({ ...input, measure: 'absolute' });
  expect(Array.from(session.view().comparisons?.values() ?? [], (c) => c.leaders)).toEqual([
    ['East', 'North'],
  ]);
  session.newConversation();
  expect(session.view().comparisons).toBeUndefined();
});

it('stores a shared answer and keeps it after revocation without the original rows', async () => {
  const { bodies } = stubCustomModel([compare, () => modelText('Ready.')]);
  const harness = liveEditorDeps(chart);
  const session = await connectedSession(harness);
  const initial = sentBody(session.preview(ask));
  session.setSendRows(true);
  session.send(ask);
  const entry = await settled(session);
  expect(entry).toEqual({
    role: 'assistant',
    id: expect.any(String),
    status: 'done',
    text: [
      `Region from 2023 to 2024. ${answer}`,
      '',
      '| Region | Absolute | Percentage |',
      '| --- | ---: | ---: |',
      '| North | +20 | +25% |',
      '| South | −10 | −10% |',
      '| East | +20 | +50% |',
      '| West | +12 | Undefined because 2023 is zero. |',
    ].join('\n'),
    changes: [],
  });
  expect(harness.savedRecords.at(-1)?.transcript.entries.at(-1)).toEqual(entry);
  session.setSendRows(false);
  session.send(ask);
  await settled(session);
  expect(bodies.slice(1)).toEqual([
    {
      ...initial,
      messages: [
        initial.messages[0],
        { role: 'user', content: ask },
        { role: 'assistant', content: `Region from 2023 to 2024. ${answer}` },
        initial.messages[1],
      ],
    },
  ]);
});

it('requires a one-time grant for editing and drops the evidence before Continue', async () => {
  const { bodies } = stubCustomModel([
    mixed,
    mixed,
    () =>
      sseResponse([
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
      ]),
    () => modelText('Ready.'),
  ]);
  const harness = liveEditorDeps(chart);
  const session = await connectedSession(harness);
  const initial = sentBody(session.preview('Continue'));
  session.send(ask);
  const entry = await settled(session);
  expect(entry).toMatchObject({
    text: '',
    comparison: 'local',
    status: 'failed',
    needs: 'rows',
    detail: 'Share rows to use the comparison in an edit.',
  });
  if (!entry) throw Error('Missing comparison');
  expect(bodies).toHaveLength(1);
  session.retry(entry.id, { shareRows: true });
  const limit = await settled(session);
  expect(limit?.status).toBe('limit');
  expect(session.view().continueReplyId).toBe(limit?.id);
  expect(bodies[2].messages.at(-1)).toMatchObject({
    role: 'tool',
    content: expect.stringContaining(answer),
  });
  session.send('Continue');
  await settled(session);
  expect(bodies.slice(3)).toEqual([
    {
      ...initial,
      messages: [
        initial.messages[0],
        { role: 'user', content: ask },
        { role: 'user', content: ask },
        initial.messages[1],
      ],
    },
  ]);
  expect(session.view().sendRows).toBe(false);
});

it('allows local comparison under workspace policy and blocks a sharing retry', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server, { sendRows: false });
  const harness = liveEditorDeps(chart);
  const session = createAssistantSession({
    organization: {
      host: location.host,
      transport: createOrganizationTransport(
        { currentToken: () => server.token, refreshToken: async () => null },
        (input, init) => globalThis.fetch(input, init),
      ),
    },
    commands: harness.deps,
    record: null,
    saveRecord: harness.saveRecord,
    hostname: 'localhost',
  });
  registerSessionCleanup(session);
  await session.restore();
  await server.provider.queue(CHAT, {
    frames: (await mixed().text())
      .split('\n\n')
      .filter(Boolean)
      .map((frame) => `${frame}\n\n`),
  });
  session.send(ask);
  const entry = await settled(session);
  expect(entry).toMatchObject({
    text: '',
    comparison: 'local',
    status: 'failed',
    needs: 'rows',
    error: session.view().rowRestriction,
  });
  if (!entry) throw Error('Missing local comparison');
  expect(session.view().comparisons?.get(entry.id)?.conclusion).toBe(answer);
  session.retry(entry.id, { shareRows: true });
  expect(session.view().running).toBe(false);
  expect((await server.provider.requests()).filter((r) => r.path === CHAT)).toHaveLength(1);
});

it('keeps the host answer through a completed shared edit and discards later model claims', async () => {
  const text = 'East gained 50% from 2023 to 2024';
  const { bodies } = stubCustomModel([
    mixed,
    () => modelTools([{ name: 'text_set', input: { key: 'title', text } }]),
    () => modelText('West gained the most.'),
    () => modelText('Ready.'),
  ]);
  const harness = liveEditorDeps(chart);
  const session = await connectedSession(harness);
  session.setSendRows(true);
  session.send(ask);
  const entry = await settled(session);
  const label = 'Set the title to “East gained 50% from 2023 to 2024”';
  expect(entry?.changes).toEqual([{ operation: 'text.set', label, ref: 'chrome:title' }]);
  expect(harness.state().history.past.map((step) => step.label)).toEqual([`Assistant: ${label}`]);
  session.setSendRows(false);
  session.send(ask);
  await settled(session);
  expect(bodies[3].messages.slice(1, -1)).toEqual([
    { role: 'user', content: ask },
    { role: 'assistant', content: `Region from 2023 to 2024. ${answer}` },
  ]);
});

it('a failed local comparison offers no model request to edit', async () => {
  const { bodies } = stubCustomModel([]);
  const project = newProject(tableSpec([...rows, rows[0]]));
  const studio = await renderStudio({ project });
  await connectEndpoint(studio);
  await studio.getByRole('button', { name: 'Compare values', exact: true }).click();
  await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
  const log = studio.getByRole('log');
  await expect
    .element(
      log.getByText('More than one row has the same label and period. Choose a unique label.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Edit request', exact: true }))
    .not.toBeInTheDocument();
  expect(bodies).toEqual([]);
});

it('defaults to a single series when only the date and measures could be labels', async () => {
  const { bodies } = stubCustomModel([]);
  const project = newProject(
    tableSpec([
      { Date: '2020-02-01', unemployment_rate: 3.5, participation: 63.3 },
      { Date: '2020-04-01', unemployment_rate: 14.8, participation: 60.1 },
    ]),
  );
  const studio = await renderStudio({ project });
  await connectEndpoint(studio);
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await button('Compare values').click();
  await expect.element(button('Single series Label')).toBeVisible();
  await button('Percentage Measure').click();
  await studio.getByRole('option', { name: 'Absolute', exact: true }).click();
  await button('Calculate').click();
  const log = studio.getByRole('log');
  await expect
    .element(log.getByText('Unemployment rate rose from 3.5 to 14.8, +11.3.', { exact: true }))
    .toBeVisible();
  const table = log.getByRole('table', {
    name: 'Unemployment rate (Date) from 2020-02-01 to 2020-04-01.',
  });
  expect(
    table
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['MeasureAbsolutePercentage', 'Unemployment rate+11.3+322.86%']);
  expect(bodies).toEqual([]);
});

it('fits every percentage in the reopened comparison at the default 320 px panel width', async () => {
  stubCustomModel([compare]);
  const studio = await renderStudio({
    project: newProject(tableSpec(rows, { chrome: { title: 'Regional sales' } })),
  });
  await connectEndpoint(studio);
  const options = await openSentOptions(studio);
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await send(studio, ask);
  const log = studio.getByRole('log');
  await expect.element(log.getByRole('table', { name: 'Region from 2023 to 2024.' })).toBeVisible();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'Regional sales', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const table = log.getByRole('table');
  await expect.element(table).toBeVisible();
  await document.fonts.ready;
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const bounds = panel.element().getBoundingClientRect();
  await expect
    .element(studio.getByRole('separator', { name: 'Resize assistant' }))
    .toHaveAttribute('aria-valuenow', '320');
  expect(
    table
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual([
    'RegionAbsolutePercentage',
    'North+20+25%',
    'South−10−10%',
    'East+20+50%',
    'West+12Undefined because 2023 is zero.',
  ]);
  for (const cell of [
    table.getByRole('columnheader', { name: 'Percentage' }),
    table.getByRole('cell', { name: 'Undefined because 2023 is zero.' }),
  ]) {
    expect(cell.element().getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right);
  }
});

it('keeps a local comparison across a title change but drops it after a cell edit', async () => {
  stubCustomModel([]);
  const harness = liveEditorDeps(chart);
  const session = await connectedSession(harness);
  session.compare(input);
  const id = session.view().transcript.entries.at(-1)?.id ?? '';
  expect(session.view().comparisons?.get(id)?.conclusion).toBe(answer);
  harness.commands.apply({ name: 'text.set', input: { key: 'title', text: 'Sales' } });
  session.editorChanged();
  expect(session.view().comparisons?.get(id)?.conclusion).toBe(answer);
  harness.commands.apply({
    name: 'data.setCells',
    input: { start: { row: 0, column: '2024' }, cells: [['200']] },
  });
  session.editorChanged();
  expect(harness.state().history.past.map((step) => step.label)).toEqual([
    'Set the title to “Sales”',
    'Edit 2024, row 1',
  ]);
  expect(session.view().comparisons?.has(id)).toBeFalsy();
  expect(session.view().transcript.entries.at(-1)).toEqual(marker);
});

it('Compare values shows years at the precision of the less precise observation', async () => {
  const { bodies } = stubCustomModel([]);
  const project = newProject(
    tableSpec(
      [
        { year: 1990, series: 'Japan', life_expectancy: 78.12 },
        { year: 2020, series: 'Japan', life_expectancy: 83.8429268292683 },
        { year: 1990, series: 'Brazil', life_expectancy: 66.123 },
        { year: 2020, series: 'Brazil', life_expectancy: 74.767 },
        { year: 1990, series: 'United States of America', life_expectancy: 75.1234567891011 },
        { year: 2020, series: 'United States of America', life_expectancy: 76.8893104476377 },
      ],
      { fields: { life_expectancy: { type: 'number', unit: 'years' } } },
    ),
  );
  const studio = await renderStudio({ project });
  await connectEndpoint(studio);
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await button('Compare values').click();
  await button('Percentage Measure').click();
  await studio.getByRole('option', { name: 'Absolute', exact: true }).click();
  await button('Calculate').click();
  const log = studio.getByRole('log');
  await expect.element(log.getByRole('table')).toBeVisible();
  expect(
    log
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual([
    'seriesAbsolutePercentage',
    'Japan+5.72 years+7.33%',
    'Brazil+8.644 years+13.07%',
    'United States of America+1.766 years+2.35%',
  ]);
  await document.fonts.ready;
  const table = log.getByRole('table').element();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true }).element();
  expect(table.getBoundingClientRect().right).toBeLessThanOrEqual(
    panel.getBoundingClientRect().right,
  );
  for (const cell of log.getByRole('cell').elements())
    expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth);
  await expect
    .element(
      log.getByText('Brazil had the largest absolute gain at +8.644 years.', { exact: true }),
    )
    .toBeVisible();
  expect(bodies).toEqual([]);
});

it('Replace keeps an unsent question and Undo restores the comparison on its original rows', async () => {
  const { bodies } = stubCustomModel([]);
  const studio = await renderStudio({ project: chart });
  await connectEndpoint(studio);
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await button('Compare values').click();
  await button('Calculate').click();
  const log = studio.getByRole('log');
  const table = log.getByRole('table');
  await expect.element(table).toBeVisible();
  const prior =
    'Region from 2023 to 2024.RegionAbsolutePercentageNorth+20+25%South−10−10%East+20+50%West+12Undefined because 2023 is zero.';
  await expect.element(table).toHaveTextContent(prior);
  const question = studio.getByRole('textbox', { name: 'Request', exact: true });
  await question.fill('How did the regions compare?');
  await goToStep(studio, 'Data');
  await paste(document.body, 'Region,2023,2024\nNorth,25,35\nSouth,20,30');
  await studio
    .getByRole('dialog')
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect.element(log.getByText(/Data changed/)).toBeVisible();
  await expect.element(question).toHaveValue('How did the regions compare?');
  await expect.element(table).not.toBeInTheDocument();
  const replaced = log.element().textContent;
  await button('Undo').click();
  await expect.element(table).toHaveTextContent(prior);
  expect(replaced).toContain(
    'The data changed. Use Compare values to recalculate with the current chart.',
  );
  await expect.element(question).toHaveValue('How did the regions compare?');
  await button('Redo').click();
  await expect.element(table).not.toBeInTheDocument();
  await expect.element(question).toHaveValue('How did the regions compare?');
  expect(bodies).toEqual([]);
});
