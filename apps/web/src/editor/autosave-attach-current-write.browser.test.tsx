/**
 * A write of the open edit that lands after a map's boundaries attach marks the chart saved: the
 * attach moves the write in flight onto the attached project, which saves the same text. Apart
 * from `autosave-attach-older-write.browser.test.tsx` because a set that has loaded stays loaded
 * for the file, and this case needs the world boundaries to fail first.
 *
 * The world atlas module is mocked as an atlas with no countries, so opening the saved map fails,
 * then filled with the real atlas so Try again loads it and the open chart attaches it.
 */
import { expect, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { savedWorldMap } from '../steps/visualize/refine/map/fixtures/match-projects';
import { openStore } from '../store/open-store';
import { holdAutosave, runPendingAutosave, saveStatus } from '../test/autosave';
import { renameDocument } from '../test/document-menu';
import { holdChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { preview, type Studio } from '../test/visualize-step';

type Atlas = Record<string, unknown>;

/** The world atlas the mocked module hands out, empty until the case fills it. */
const atlas: Atlas = {};
let realAtlas: Atlas = {};

vi.doMock('world-atlas/countries-50m.json', async (importOriginal) => {
  realAtlas = ((await importOriginal()) as { default: Atlas }).default;
  return { default: atlas };
});

function button(studio: Studio, name: string) {
  return studio.getByRole('button', { name, exact: true });
}

/** The title and revision the library store holds for chart `id`. */
async function storedMeta(id: string): Promise<{ title?: string; revision: number }> {
  const { store } = await openStore();
  const meta = (await store.get(id))?.meta;
  if (!meta) throw new Error(`The library holds no chart ${id}.`);
  return { title: meta.title, revision: meta.revision };
}

function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

test('A write of the open edit that lands after the attach marks the chart saved', async () => {
  holdAutosave();
  const studio = await renderStudio({ project: savedWorldMap() });
  await expect.element(button(studio, 'Try again')).toBeVisible();
  const opened = (await storedMeta(openedChartId())).revision;
  await renameDocument(studio, 'Renamed');
  const release = await holdChartWrites();
  await runPendingAutosave(studio);

  Object.assign(atlas, realAtlas);
  await button(studio, 'Try again').click();
  await expect
    .element(preview(studio).getByRole('listitem', { name: 'Japan: 2.60', exact: true }))
    .toBeVisible();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saving$/);
  await release();

  // Saved with no second write: the attached project is the one that write saved.
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  // IndexedDB increments the revision once per put, so opened + 1 proves exactly one write.
  expect(await storedMeta(openedChartId())).toEqual({ title: 'Renamed', revision: opened + 1 });
  await expect.element(button(studio, 'Undo')).toBeEnabled();
});
