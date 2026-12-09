/**
 * What autosave does when a map's boundaries load after the chart opened: the attach is no edit,
 * so it writes nothing and leaves the chart saved, a write in flight of the project it replaced
 * still marks the chart saved when it lands, and a write of an older project does not.
 *
 * The world boundaries' module is mocked as an atlas with no countries, so opening the saved map
 * fails, then filled with the real atlas so Try again loads it and the open chart attaches it, as
 * a set that failed earlier and loads later does in the running editor.
 *
 * Each case of the old function-level test is kept here through the editor:
 * - the attached project has its boundaries: the map draws Japan;
 * - it serializes as the project it replaced and the saved snapshot moves to it: the status stays
 *   Saved and no write happens;
 * - a write in flight of the replaced project moves to it: the write lands and the status is Saved;
 * - unsavedSince stays null and the history stays empty: the status reads Saved and Undo is off;
 * - an older snapshot and a write of another project are left alone: after a held write of the
 *   first rename lands, the chart is not marked saved, and the second rename is the one stored.
 */
import { expect, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { savedWorldMap } from '../steps/visualize/refine/map/fixtures/match-projects';
import { holdAutosave, runPendingAutosave, saveStatus } from '../test/autosave';
import { storedTitle } from '../test/chart-lock';
import { renameDocument } from '../test/document-menu';
import { holdChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { preview, type Studio } from '../test/visualize-step';

/** The world atlas the mocked module hands out: empty until a case fills it. */
const atlas: Record<string, unknown> = {};
let realAtlas: Record<string, unknown> = {};

vi.doMock('world-atlas/countries-50m.json', async (importOriginal) => {
  realAtlas = ((await importOriginal()) as { default: Record<string, unknown> }).default;
  return { default: atlas };
});

function button(studio: Studio, name: string) {
  return studio.getByRole('button', { name, exact: true });
}

function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

/** Opens the saved world map, whose boundaries fail to load, and waits for its Try again. */
async function openFailedMap(): Promise<Studio> {
  for (const key of Object.keys(atlas)) delete atlas[key];
  const studio = await renderStudio({ project: savedWorldMap() });
  await expect.element(button(studio, 'Try again')).toBeVisible();
  return studio;
}

/** Fills the atlas and presses Try again, then waits for the map to draw. */
async function loadBoundaries(studio: Studio) {
  Object.assign(atlas, realAtlas);
  await button(studio, 'Try again').click();
  await expect
    .element(preview(studio).getByRole('listitem', { name: 'Japan: 2.60', exact: true }))
    .toBeVisible();
}

test('Boundaries that load after a failed open draw the map, and the chart stays saved with nothing to undo', async () => {
  holdAutosave();
  const studio = await openFailedMap();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);

  await loadBoundaries(studio);

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect.element(button(studio, 'Undo')).toBeDisabled();
});

test('A write in flight when the boundaries attach still marks the chart saved when it lands', async () => {
  holdAutosave();
  const studio = await openFailedMap();
  await renameDocument(studio, 'Renamed');
  const release = await holdChartWrites();
  await runPendingAutosave(studio);

  await loadBoundaries(studio);
  await release();

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect.poll(() => storedTitle(openedChartId())).toBe('Renamed');
});

test('A write of an older edit that lands after the attach does not mark the newer edit saved', async () => {
  holdAutosave();
  const studio = await openFailedMap();
  await renameDocument(studio, 'Renamed');
  const release = await holdChartWrites();
  await runPendingAutosave(studio);
  await renameDocument(studio, 'Renamed twice');

  await loadBoundaries(studio);
  await release();

  await expect.poll(() => storedTitle(openedChartId())).toBe('Renamed');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saving$/);
  await runPendingAutosave(studio);
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect.poll(() => storedTitle(openedChartId())).toBe('Renamed twice');
});
