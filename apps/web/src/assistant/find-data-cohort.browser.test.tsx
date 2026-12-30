/** Exercises the public snapshot choices and scope checks through the real editor and session. */
import { emptyTranscript } from '@openstudio/core/assistant/transcript';
import { acceptedSource } from '@openstudio/core/opendata/accepted-source';
import { queryOrigin } from '@openstudio/core/opendata/query-origin';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { beforeAll, expect, it } from 'vitest';
import { openStore } from '../store/open-store';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { findDataKeys, proposedData, renderFindDataSession } from '../test/find-data';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { stubOpenData } from '../test/opendata';
import { renderStudio } from '../test/studio';
import { goToStep } from '../test/visualize-step';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const fixed =
  'Show Rent over time for only these 2 states in every year: Illinois, Iowa. Keep the current measure and units.';
const trend = 'See this over time · needs more years';
const drift = 'This result does not keep the same 2 states.';
const sql = 'SELECT State, Year, Rent FROM "hud/fair-market-rents"';
const years = [
  ['Illinois', 2023, 1100],
  ['Illinois', 2024, 1200],
  ['Iowa', 2023, 870],
  ['Iowa', 2024, 900],
];
const expanded = [...years, ['Ohio', 2023, 1000], ['Ohio', 2024, 1020]];

function snapshot() {
  const saved = queryOrigin({ title: 'Rent', sql: `${sql} WHERE Year = 2024` }, 0);
  if (!saved.ok) throw Error(saved.reason);
  return {
    ...pastedProject(
      dataTable([
        { State: 'Illinois', Year: 2024, Rent: 1200 },
        { State: 'Iowa', Year: 2024, Rent: 900 },
      ]),
    ),
    dataOrigin: saved.origin,
  };
}

function proposals(...replies: (typeof years)[]) {
  const model = stubFindDataModel([
    () => modelTools([{ name: 'revise_opendata', input: { question: 'More years for rent' } }]),
    ...replies.flatMap((_, i) => [
      () =>
        modelTools([
          {
            name: 'propose_data',
            input: { ...proposedData().proposal, sql, title: `Rent proposal ${i + 1}` },
          },
        ]),
      () => modelText(),
    ]),
  ]);
  let index = 0;
  const network = stubOpenData({
    '/v1/query': () => {
      const rows = replies[index++];
      return Response.json({
        columns: ['State', 'Year', 'Rent'],
        types: ['VARCHAR', 'INTEGER', 'DOUBLE'],
        rows,
        row_count: rows.length,
        truncated: false,
        warnings: [],
      });
    },
  });
  return () => structuredClone([model.bodies, network.requests]);
}

async function panel(...replies: (typeof years)[]) {
  await findDataKeys();
  const requests = proposals(...replies);
  const project = snapshot();
  const studio = await renderStudio({
    project,
    hash: '#/data',
    beforeMount: async () => {
      const { store } = await openStore();
      const [chart] = await store.list();
      await store.putAssistant(chart.id, {
        sendRows: false,
        transcript: emptyTranscript(),
        acceptedPublicSource: acceptedSource(project),
      });
    },
  });
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await button('Assistant').click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  return { studio, request, requests, button };
}

it('preselects the same states and fills editable questions without a request', async () => {
  const { studio, button, requests, request } = await panel();
  await button(trend).click();
  const group = studio.getByRole('radiogroup', { name: 'States to include' });
  await expect.element(group.getByRole('radio', { name: 'These same 2 states' })).toBeChecked();
  await expect.element(request).toHaveValue('');
  await button('Fill request').click();
  await expect.element(request).toHaveValue(fixed);
  await expect.element(request).toHaveFocus();
  await group.getByText("Each year's top 2 states", { exact: true }).click();
  await button('Fill request').click();
  await expect
    .element(request)
    .toHaveValue(
      "Show Rent over time for each year's top 2 states. The states can change each year. Keep the current measure and units.",
    );
  await group.getByText('All available states', { exact: true }).click();
  await button('Fill request').click();
  await expect
    .element(request)
    .toHaveValue(
      'Show Rent over time for all available states. Keep the current measure and units.',
    );
  expect(requests()).toEqual([[], []]);
});

it('blocks a wider result after a text revision and offers both local remedies', async () => {
  const { studio, button, requests, request } = await panel(years, expanded);
  await button(trend).click();
  await button('Fill request').click();
  await request.fill(`${fixed} Include 2023.`);
  await button('Send').click();
  await expect.element(button('Use this data')).toBeEnabled();
  await expect.element(button('Review as line chart')).toBeEnabled();
  await request.fill('Include the latest year too.');
  await button('Send').click();
  await expect.element(studio.getByRole('heading', { name: 'Rent proposal 2' })).toBeVisible();
  await expect.element(studio.getByText(drift, { exact: true })).toBeVisible();
  await expect.element(button('Use this data')).toBeDisabled();
  const sent = requests();
  await button('Edit request').click();
  await expect.element(request).toHaveValue('Include the latest year too.');
  await button('Request the same states again').click();
  await expect.element(request).toHaveValue(fixed);
  await expect.element(request).toHaveFocus();
  expect(requests()).toEqual(sent);
});

it('emptying the filled request drops its states, so the next request can add more', async () => {
  const { button, request } = await panel(expanded);
  await button(trend).click();
  await button('Fill request').click();
  await expect.element(request).toHaveValue(fixed);
  await request.fill('');
  await request.fill('Show every state in both years.');
  await button('Send').click();
  await expect.element(button('Use this data')).toBeEnabled();
  await expect.element(button('Review as line chart')).not.toBeInTheDocument();
});

it('compares scope before the preview but lets a typed request expand the population', async () => {
  const { studio, button, request } = await panel(expanded);
  await request.fill('Include Ohio too.');
  await button('Send').click();
  const scope = studio.getByRole('list', { name: 'Data scope' });
  await expect.element(scope).toBeVisible();
  expect(
    scope
      .getByRole('listitem')
      .elements()
      .map((row) => row.textContent),
  ).toEqual([
    '2 states now, 3 in this result.',
    '2 rows now, 6 in this result.',
    '2024 now, 2023–2024 in this result.',
    'Measure: Rent.',
    'Units not reported.',
  ]);
  const preview = studio.getByRole('img', { name: 'Import preview' });
  await expect.element(preview).toBeVisible();
  expect(
    scope.element().compareDocumentPosition(preview.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await expect.element(button('Use this data')).toBeEnabled();
});

it('rechecks the exact names at acceptance and on Check again without another query', async () => {
  await findDataKeys();
  const requests = proposals(years);
  const studio = await renderFindDataSession({ flagged: false, project: snapshot() });
  const { session, editor } = studio.read();
  session.send(fixed, { cohort: { field: 'State', names: ['Illinois', 'Iowa'] } });
  await expect.poll(() => session.view().findData?.review?.status).toBe('current');
  await expect.poll(() => session.view().running).toBe(false);
  const pending = session.view().findData;
  if (!pending?.proposal) throw Error('Expected a reviewed proposal.');
  const before = editor.commandDeps.getState().history;
  const sent = requests();
  // A changed proposal would also fail the preview signature. Check the specific refusal.
  pending.proposal.imported.rows[0].State = 'Ohio';
  expect(await session.useProposal()).toBe(false);
  const refused = {
    status: 'refused',
    options: [],
    reason: drift,
    changedCohort: true,
    scope: [
      { kind: 'groups', text: '2 states now, 3 in this result.' },
      { kind: 'rows', text: '2 rows now, 4 in this result.' },
      { kind: 'dates', text: '2024 now, 2023–2024 in this result.' },
      { kind: 'measure', text: 'Rent' },
      { kind: 'units', text: 'Units not reported.' },
      { kind: 'gap', text: 'Ohio is missing 2024.' },
      { kind: 'gap', text: 'Illinois is missing 2023.' },
    ],
  };
  // The scope and its remedy show at once, without Check again.
  expect(session.view().findData?.review).toEqual({ ...refused, recheck: true });
  await session.checkReview();
  expect(session.view().findData?.review).toEqual(refused);
  expect(await session.useProposal()).toBe(false);
  expect(editor.commandDeps.getState().history).toEqual(before);
  expect(requests()).toEqual(sent);
});

it('Suggest charts clears the chosen states with the submitted draft', async () => {
  const { studio, button, request } = await panel();
  await button(trend).click();
  await button('Fill request').click();
  await expect.element(request).toHaveValue(fixed);
  const suggestions = stubFindDataModel([() => modelText()]);
  await studio
    .getByRole('region', { name: 'Assistant request' })
    .getByRole('button', { name: 'Suggest from this request', exact: true })
    .click();
  await expect.element(request).toHaveValue('');
  await expect.poll(() => suggestions.bodies.length).toBe(1);
  proposals(expanded);
  await request.fill('Include Ohio too.');
  await button('Send').click();
  await expect.element(button('Use this data')).toBeEnabled();
});

it('a replacement from Publish drops the chosen states before a new request', async () => {
  const { studio, button, request } = await panel(expanded.filter((row) => row[1] === 2024));
  await button(trend).click();
  await button('Fill request').click();
  await expect.element(request).toHaveValue(fixed);
  await button('Choose a chart type').click();
  await studio
    .getByRole('grid', { name: 'Bars' })
    .getByRole('row', { name: 'Bar', exact: true })
    .click();
  await goToStep(studio, 'Publish');
  await button('Go to Checks').click();
  const message = 'Alt text is automatic. Write one in Annotate.';
  await studio
    .getByRole('region', { name: 'Checks' })
    .getByRole('listitem')
    .filter({ hasText: message })
    .getByRole('button', { name: 'Fix with assistant' })
    .click();
  await expect.element(request).toHaveValue(message);
  await request.fill('Include Ohio too.');
  await button('Send').click();
  await expect.element(button('Use this data')).toBeEnabled();
});

it('editing a failed example keeps the chosen states when the model proposes more years', async () => {
  const { studio, button, request } = await panel();
  await button(trend).click();
  await button('Fill request').click();
  await expect.element(request).toHaveValue(fixed);
  stubFindDataModel([
    () => Response.json({ error: { message: 'Invalid request' } }, { status: 400 }),
  ]);
  await button('Send').click();
  await button('Edit request').click();
  await expect.element(request).toHaveValue(fixed);
  proposals(expanded);
  await request.fill(`${fixed} Include 2023.`);
  await button('Send').click();
  await expect.element(studio.getByText(drift, { exact: true })).toBeVisible();
  await expect.element(button('Use this data')).toBeDisabled();
});

it('offers a line alongside direct import for a trend without a fixed cohort', async () => {
  const { studio, button, requests } = await panel(expanded);
  await button(trend).click();
  await studio
    .getByRole('radiogroup', { name: 'States to include' })
    .getByText('All available states', { exact: true })
    .click();
  await button('Fill request').click();
  await button('Send').click();
  await expect.element(button('Use this data')).toBeEnabled();
  const sent = requests();
  await button('Review as line chart').click();
  await expect.element(studio.getByRole('img', { name: 'Line chart preview' })).toBeVisible();
  await button('Use data and change chart').click();
  await expect.element(button('Undo')).toHaveAccessibleDescription('Use OpenData data');
  expect(requests()).toEqual(sent);
});
