/** Import resets and candidate handoff against the real editor and assistant session. */
import { importDelimited } from '@openstudio/core/document';
import { replaceSource } from '@openstudio/core/project';
import { expect, it } from 'vitest';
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
import { stubOpenData } from '../test/opendata';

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
  stubFindDataModel(proposalAnswers());
  const studio = await readyPlan();
  const imported = importDelimited('City,Population\nChicago,2700000\nDes Moines,210000');
  await expect(
    studio.read().editor.importTable(imported, { mode: 'replace', mapping: {} }),
  ).resolves.toEqual({ ok: true, value: undefined });
  await expect.poll(() => studio.read().view.findData).toBeUndefined();
  expect(studio.read().editor.commandDeps.getState().findDataRequest).toBeNull();
  expect(studio.read().editor.commandDeps.getState().history).toEqual({
    past: [{ project: studio.project, label: 'Replace data' }],
    present: replaceSource(studio.project, imported, {}),
    future: [],
  });
  expect(await studio.read().session.useProposal()).toBe(false);
  expect(studio.read().view.candidates).toBeUndefined();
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
