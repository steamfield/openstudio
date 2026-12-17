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
  FIND_REQUEST,
  findDataKeys,
  OD_KEY,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  renderFindDataSession,
  sendSessionFindData,
} from '../test/find-data';
import { renderFindDataImportSession } from '../test/find-data-import';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { stubOpenData, untilAborted } from '../test/opendata';
import AssistantPanel from './AssistantPanel';
import { keepOpenDataKey } from './keys/vault';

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

it('a regular data import retires the earlier public-data plan', async () => {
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
  await expect.poll(() => studio.read().view.findData).toBeUndefined();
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
  expect(studio.read().view.transcript.entries).toEqual([]);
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
  await expect.element(request).toHaveValue('');
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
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
    imported: {
      ...expected.imported,
      rows: expected.imported.rows.map((row) => ({
        ...row,
        [expected.imported.key]: expect.any(String),
      })),
    },
  });
});

it.each([
  'reply',
  'suggestions',
  'data',
] as const)('a dataset request arriving during %s waits after that run stops', async (kind) => {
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
      content: `${QUESTION}\n\nChosen dataset: ${FIND_REQUEST.dataset}\n${FIND_REQUEST.summary.name}`,
    },
  ]);
  expect(studio.read().editor.commandDeps.getState().history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
});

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
