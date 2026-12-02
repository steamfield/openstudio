/** Import resets and candidate handoff against the real editor and assistant session. */
import { importDelimited } from '@openstudio/core/document';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { replacedData } from '@openstudio/core/operations/import-open-data';
import { expect, it } from 'vitest';
import { paste } from '../test/clipboard';
import {
  findDataKeys,
  modelText,
  modelTools,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  renderFindDataSession,
  stubFindDataModel,
} from '../test/find-data';
import { renderFindDataImportSession } from '../test/find-data-import';
import { stubOpenData, untilAborted } from '../test/opendata';

async function readyPlan() {
  stubOpenData({ '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }) });
  const studio = await renderFindDataSession();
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
  await expect
    .poll(() => studio.read().view.findData?.proposal?.proposal)
    .toEqual(proposedData().proposal);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  const imported = importDelimited('City,Population\nChicago,2700000\nDes Moines,210000');
  await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Preview your data' })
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
  await expect.poll(() => signal !== undefined).toBe(true);
  await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Preview your data' })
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
