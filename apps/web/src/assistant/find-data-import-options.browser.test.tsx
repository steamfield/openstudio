/** Exercises compatibility, approval and the single import undo boundary. */
import { needsGeography, withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { acceptedSource } from '@openstudio/core/opendata/accepted-source';
import {
  applied,
  moveNote,
  PORTRAIT,
} from '@openstudio/core/operations/social-layout.test-support';
import { chartOf } from '@openstudio/core/spec-kind';
import { choroplethProject } from '@openstudio/core/test/fixtures/map-geographies';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { onGeographyLoaded } from '../charts/geography';
import { editorOver } from '../charts/geography-editor.test-support';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { downloadProject } from '../test/data-step';
import {
  buildFindDataChart,
  DATASET,
  findDataKeys,
  proposalAnswers,
  proposedData,
  QUESTION,
  renderFindDataSession,
  SQL,
  sendFindData,
  sendSessionFindData,
} from '../test/find-data';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { renderStudio } from '../test/studio';
import { createAssistantSession } from './assistant-session';
import { openDataNetwork } from './find-data-panel.test-support';
import { planReady, queryNetwork } from './find-data-session.test-support';
import { reviewProposal } from './open-data-revision';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const rows = [
  ['Illinois', 1100, 2023],
  ['Illinois', 1200, 2024],
  ['Iowa', 800, 2023],
  ['Iowa', 900, 2024],
];
const question = 'Show both years';
function bars() {
  const project = applied(
    pastedProject(
      dataTable([
        { State: 'Illinois', Rent: 1200 },
        { State: 'Iowa', Rent: 900 },
      ]),
    ),
    [
      {
        name: 'chartType.choose',
        input: { type: 'bar', assignment: { labels: ['State'], values: ['Rent'] } },
      },
      { name: 'text.set', input: { key: 'title', text: 'Rents' } },
      {
        name: 'annotation.add',
        input: { draft: { kind: 'text', x: '1200', y: 'Illinois', text: 'Highest' } },
      },
      moveNote(PORTRAIT, 'phase-3-id', 3, 4),
    ],
  );
  return {
    ...project,
    dataOrigin: {
      kind: 'opendata' as const,
      title: 'Rent',
      datasets: [DATASET.ref],
      sql: SQL,
      params: [],
      retrievedAt: '2026-12-02T09:30:00Z',
      url: DATASET.pageUrl,
    },
  };
}

function revision(columns = ['State', 'Rent', 'Year']) {
  const proposal = {
    ...proposedData().proposal,
    sql: `SELECT ${columns.join(', ')} FROM "hud/fair-market-rents"`,
  };
  const model = stubFindDataModel([
    () => modelTools([{ name: 'revise_opendata', input: { question } }]),
    () => modelTools([{ name: 'propose_data', input: proposal }]),
    () => modelText(),
    () => modelText('No changes.'),
    () => modelTools([{ name: 'propose_data', input: proposedData().proposal }]),
    () => modelText(),
  ]);
  const network = stubOpenData({
    '/v1/query': ({ body }) => {
      if ((body as { sql: string }).sql !== proposal.sql)
        return Response.json({
          columns: ['State', 'Rent'],
          types: ['VARCHAR', 'INTEGER'],
          rows: [
            ['Illinois', 1300],
            ['Iowa', 1000],
          ],
          row_count: 2,
          truncated: false,
          warnings: [],
        });
      return Response.json({
        columns,
        types: columns.map((name) => (name === 'State' ? 'VARCHAR' : 'INTEGER')),
        rows: rows.map((row) =>
          columns.map((name) => row[['State', 'Rent', 'Year'].indexOf(name)]),
        ),
        row_count: rows.length,
        truncated: false,
        warnings: [],
      });
    },
  });
  return () => structuredClone([model.bodies, network.requests]);
}

async function reviewPanel(columns?: string[]) {
  await findDataKeys();
  const sent = revision(columns);
  const studio = await renderStudio({ hash: '#/data', project: bars() });
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await button('Assistant').click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill(question);
  await button('Send').click();
  await expect.element(studio.getByRole('heading', { name: 'Rent by state' })).toBeVisible();
  return { studio, request, button, sent };
}

function planHeadings(studio: Awaited<ReturnType<typeof renderStudio>>) {
  return studio
    .getByRole('region', { name: 'Data plan', exact: true })
    .getByRole('heading')
    .elements()
    .map((heading) => heading.textContent);
}

it('a new chart’s first plan shows the request once and leaves out changes to rows and edits', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Use this data', exact: true }))
    .toBeEnabled();
  expect(planHeadings(studio)).toEqual([
    'Rent by state',
    'Chart fit',
    'Still to do',
    'How it was shaped',
    'Known limitation',
  ]);
  const plan = studio.getByRole('region', { name: 'Data plan', exact: true });
  await expect.element(plan.getByText('Ready to use.', { exact: true })).toBeVisible();
  await expect.element(plan.getByText(QUESTION, { exact: true })).toHaveLength(1);
});

it('a refused import disables Use, offers Edit request and gives chat the remedy without rows', async () => {
  const { studio, request, button, sent } = await reviewPanel(['State', 'Year']);
  const before = sent();
  await expect
    .element(
      studio.getByText('The new rows have no Rent column. Edit the request to include it.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(button('Use this data')).toBeDisabled();
  await expect.element(button('Retry')).not.toBeInTheDocument();
  await button('Edit request').click();
  await expect.element(request).toHaveFocus();
  await expect.element(request).toHaveValue(question);
  await button('Back to chat').click();
  expect(sent()).toEqual(before);
  await request.fill('Why did that fail?');
  await button('Send').click();
  await expect.element(studio.getByText('No changes.', { exact: true })).toBeVisible();
  const messages = sent()[0].at(-1);
  expect(JSON.stringify(messages)).toContain(
    'The new rows have no Rent column. Edit the request to include it.',
  );
  expect(JSON.stringify(messages)).not.toContain('2023');
  await button('Review result').click();
  await button('Edit request').click();
  await request.fill('Show the latest Rent for each state');
  await button('Send').click();
  await button('Use this data').click();
  await expect.element(button('Undo')).toHaveAccessibleDescription('Use OpenData data');
  await expect.element(studio.getByRole('region', { name: 'Next step' })).toBeVisible();
});

it('line review names the note and size, and Cancel never approves the removal', async () => {
  const { studio, button, sent } = await reviewPanel();
  await expect.element(button('Review as line chart')).toBeEnabled();
  const before = sent();
  await expect.element(studio.getByText('2 categories repeat.', { exact: true })).toBeVisible();
  await button('Review as line chart').click();
  await expect.element(studio.getByRole('img', { name: 'Line chart preview' })).toBeVisible();
  await expect
    .element(studio.getByText('Removes the note “Highest”', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio.getByText('Removes the position of the note “Highest” on “Instagram portrait”', {
        exact: true,
      }),
    )
    .toBeVisible();
  const use = button('Use data and change chart');
  await expect.element(use).toBeDisabled();
  await studio.getByText('Approve removals', { exact: true }).click();
  await expect.element(use).toBeEnabled();
  await button('Cancel').click();
  await button('Review as line chart').click();
  await expect.element(use).toBeDisabled();
  expect(sent()).toEqual(before);
});

it('a table is available without a time field and commits as one import', async () => {
  const { studio, button, sent } = await reviewPanel(['State', 'Rent']);
  await expect.element(button('Review as table')).toBeEnabled();
  const before = sent();
  await expect.element(button('Review as line chart')).not.toBeInTheDocument();
  await button('Review as table').click();
  await studio.getByText('Approve removals', { exact: true }).click();
  await button('Use data as table').click();
  await expect.element(button('Undo')).toHaveAccessibleDescription('Use OpenData data');
  await expect.element(studio.getByRole('region', { name: 'Next step' })).toBeVisible();
  expect(sent()).toEqual(before);
});

it('an approved conversion resets only the reviewed position and one Undo and Redo restore both charts', async () => {
  await findDataKeys();
  const sent = revision();
  const studio = await renderFindDataSession({ flagged: false, project: bars() });
  const { session, editor } = studio.read();
  const history = () => editor.commandDeps.getState().history;
  const before = history();
  session.send(question);
  await expect.poll(() => session.view().findData?.proposal?.proposal.title).toBe('Rent by state');
  await expect.poll(() => session.view().running).toBe(false);
  const reviewed = session.view().findData?.review;
  if (!reviewed) throw new Error('Expected the review.');
  const option = reviewed.options[0];
  expect(option.calls.filter((call) => call.name === 'social.reset')).toEqual([
    {
      name: 'social.reset',
      input: { targetId: PORTRAIT.id, field: 'note', annotationId: 'phase-3-id' },
    },
  ]);
  const requests = sent();
  expect(await session.useProposal(option, false)).toBe(false);
  expect(history()).toEqual(before);
  const presses = [session.useProposal(option, true), session.useProposal(option, true)];
  expect(await Promise.all(presses)).toEqual([true, false]);
  const after = history();
  expect(after.past).toEqual([
    { label: 'Use OpenData data', project: before.present, notice: 'Removes the note “Highest”.' },
  ]);
  const chart = chartOf(after.present.spec);
  expect(chart?.encoding).toEqual({
    key: { field: '_rowId', type: 'nominal' },
    x: { field: 'Year', type: 'ordinal' },
    y: { field: 'Rent', type: 'quantitative' },
    color: { field: 'State', type: 'nominal' },
  });
  expect(after.present.source.map(({ State, Rent, Year }) => [State, Rent, Year])).toEqual(rows);
  expect(chart?.annotations).toBeUndefined();
  expect(after.present.socialLayouts).toBeUndefined();
  expect(editor.commandDeps.getState().assistant?.acceptedPublicSource).toEqual(
    acceptedSource(after.present),
  );
  editor.undo();
  expect(history().present).toEqual(before.present);
  editor.redo();
  expect(history()).toEqual(after);
  expect(sent()).toEqual(requests);
});

async function ready() {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  return studio.read();
}

it('recomputes a changed proposal at acceptance and rejects old approval after rechecking', async () => {
  const { session, editor } = await ready();
  const pending = session.view().findData;
  const old = pending?.review?.options[0];
  if (!pending?.proposal || !old) throw new Error('Expected the review.');
  pending.proposal.proposal.title = 'A different result';
  const history = editor.commandDeps.getState().history;
  expect(await session.useProposal(old, true)).toBe(false);
  expect(session.view().findData?.review?.reason).toBe('The import changed. Review it again.');
  await session.checkReview();
  expect(await session.useProposal(old, true)).toBe(false);
  expect(editor.commandDeps.getState().history).toEqual(history);
  expect(await session.useProposal()).toBe(true);
  expect(editor.commandDeps.getState().history.present.dataOrigin?.title).toBe(
    'A different result',
  );
  await editor.commandDeps.chart?.flush();
});

it('an unexpected plan failure gives the fixed refusal and logs only the error class', async () => {
  const { session, editor } = await ready();
  const pending = session.view().findData;
  if (!pending?.proposal) throw new Error('Expected the review.');
  const history = editor.commandDeps.getState().history;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  Object.defineProperty(pending.proposal.imported, 'rows', {
    get() {
      throw new TypeError('Private row');
    },
  });
  expect(await session.useProposal()).toBe(false);
  expect(session.view().findData?.review?.reason).toBe(
    "That change didn't work. Your chart is unchanged. If it keeps failing, download the project, then reload.",
  );
  expect(log.mock.calls).toEqual([['TypeError']]);
  expect(editor.commandDeps.getState().history).toEqual(history);
});

it('loads missing map boundaries before planning and accepts the attached copy', async () => {
  await findDataKeys();
  const project = withoutBundledGeometry({
    ...choroplethProject({ rows: bars().source, measure: 'Rent' }),
    dataOrigin: bars().dataOrigin,
  });
  expect(reviewProposal(project, proposedData(), true)).toEqual({
    status: 'refused',
    reason: 'The US states boundaries are not loaded, so this change cannot run. Try again.',
    options: [],
    scope: [
      { kind: 'groups', text: '2 states now, 9 in this result.' },
      { kind: 'rows', text: '2 rows now, 9 in this result.' },
      { kind: 'measure', text: 'Rent' },
      { kind: 'units', text: 'Units not reported.' },
    ],
  });
  const { deps, state } = editorOver(project);
  const session = createAssistantSession({
    commands: deps,
    record: null,
    hostname: location.hostname,
    saveRecord(record) {
      deps.dispatch({ type: 'assistantRecordChanged', record });
    },
  });
  onTestFinished(() => session.dispose());
  onTestFinished(
    onGeographyLoaded((loaded) => deps.dispatch({ type: 'boundariesAttached', loaded })),
  );
  stubFindDataModel([
    () => modelTools([{ name: 'revise_opendata', input: { question } }]),
    ...proposalAnswers(),
  ]);
  const network = queryNetwork();
  await session.restore();
  session.send(question);
  await expect.poll(() => session.view().findData?.review?.status).toBe('current');
  await expect.poll(() => session.view().running).toBe(false);
  expect(needsGeography(state().history.present)).toBeUndefined();
  expect(session.view().findData?.review?.options[0].preview).toMatch(/<svg\b/);
  expect(state().history.past).toEqual([]);
  const sent = structuredClone(network.requests);
  expect(await session.useProposal()).toBe(true);
  expect(state().history.past.map((entry) => entry.label)).toEqual(['Use OpenData data']);
  expect(network.requests).toEqual(sent);
});

it('a size-only editor cannot approve an import until the author chooses Global', async () => {
  await findDataKeys();
  revision();
  const studio = await renderFindDataSession({ flagged: false, project: bars() });
  const { session, editor } = studio.read();
  session.send(question);
  await expect.poll(() => session.view().findData?.review?.status).toBe('refused');
  await expect.poll(() => session.view().running).toBe(false);
  const line = session.view().findData?.review?.options[0];
  editor.dispatch({ type: 'routeChanged', route: { name: 'visualize', tab: 'layout' } });
  editor.dispatch({ type: 'socialChanged', change: { enabled: true, scope: 'size' } });
  session.editorChanged();
  expect(session.view().findData?.review?.reason).toBe('Choose Global to change the shared chart.');
  expect(await session.useProposal(line, true)).toBe(false);
  editor.dispatch({ type: 'socialChanged', change: { scope: 'global' } });
  session.editorChanged();
  expect(session.view().findData?.review?.reason).toBe('2 categories repeat.');
  expect(await session.useProposal(line, true)).toBe(false);
});

it('an OpenData table with integer years suggests and draws a grouped line by hand', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      Response.json({
        columns: ['year', 'series', 'rent'],
        types: ['INTEGER', 'VARCHAR', 'INTEGER'],
        rows: rows.map(([state, rent, year]) => [year, state, rent]),
        row_count: 4,
        truncated: false,
        warnings: [],
      }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await studio.getByRole('button', { name: 'Use this data', exact: true }).click();
  await expect.element(studio.getByRole('grid', { name: 'Data editor' })).toBeVisible();
  const grid = studio.getByRole('grid', { name: 'Suggested for your data' });
  expect(
    grid
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['Line', 'Area', 'TableIn use']);
  await grid.getByRole('row', { name: 'Line', exact: true }).click();
  const chart = chartOf((await downloadProject(studio)).spec);
  expect(chart?.encoding).toEqual({
    key: { field: '_rowId', type: 'nominal' },
    x: { field: 'year', type: 'temporal' },
    y: { field: 'rent', type: 'quantitative' },
    color: { field: 'series', type: 'nominal' },
  });
  expect(chart?.data.map(({ year, series, rent }) => [year, series, rent])).toEqual(
    rows.map(([state, rent, year]) => [String(year), state, rent]),
  );
});
