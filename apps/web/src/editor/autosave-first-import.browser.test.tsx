/** A waiting draft flushes immediately and still retries a failed first write on leave. */
import { pendingTableProject } from '@openstudio/core/new-chart';
import { expect, onTestFinished, test, vi } from 'vitest';
import { holdAutosave, runPendingAutosave, saveStatus } from '../test/autosave';
import { paste } from '../test/clipboard';
import { renameDocument } from '../test/document-menu';
import { savedProject } from '../test/opened-chart-id';
import { failChartWrites, restoreChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

async function failedFirstSave() {
  const studio = await renderStudio({ project: pendingTableProject('Rent'), hash: '#/data' });

  await paste(document.body, 'State,Rent\nIowa,900\nOhio,1000');
  const replace = studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true });
  await expect.element(replace).toBeEnabled();
  failChartWrites();
  await replace.click();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  restoreChartWrites();
  return studio;
}

test('edits after a failed first save wait for the normal autosave delay', async () => {
  const studio = await failedFirstSave();
  holdAutosave();
  await renameDocument(studio, 'Rent by state');
  expect((await savedProject()).source[0]?.State).toBeUndefined();
  await runPendingAutosave(studio);
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  expect((await savedProject()).source.map((row) => row.State)).toEqual(['Iowa', 'Ohio']);
});

test.each(['pagehide', 'visibilitychange'])(
  '%s retries a failed first import into a waiting draft',
  async (event) => {
    const studio = await failedFirstSave();
    if (event === 'visibilitychange') {
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      onTestFinished(() => visibility.mockRestore());
      document.dispatchEvent(new Event(event));
    } else window.dispatchEvent(new PageTransitionEvent(event));
    await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
    expect((await savedProject()).source.map((row) => [row.State, row.Rent])).toEqual([
      ['Iowa', 900],
      ['Ohio', 1000],
    ]);
  },
);

test('redoing the saved first import before Undo saves leaves the chart saved', async () => {
  const studio = await renderStudio({ project: pendingTableProject('Rent'), hash: '#/data' });
  holdAutosave();
  await paste(document.body, 'State,Rent\nIowa,900\nOhio,1000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saving$/);
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  expect((await savedProject()).source.map((row) => row.State)).toEqual(['Iowa', 'Ohio']);
});
