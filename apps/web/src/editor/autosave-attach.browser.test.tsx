/**
 * What autosave does when a map's boundaries load after the chart opened: the attach is no edit,
 * so it writes nothing and leaves the chart saved, a write in flight of the project it replaced
 * still marks the chart saved when it lands. A write of an older project, which does not, is in
 * `autosave-attach-older-write.browser.test.tsx`.
 *
 * The atlas modules are mocked as atlases with nothing in them, so opening a saved map fails, then
 * filled with the real atlas so Try again loads it and the open chart attaches it, as a set that
 * failed earlier and loads later does in the running editor. A set that has loaded stays loaded
 * for the file, so each case opens a map of another set: World countries, then Europe (the same
 * world atlas, emptied again).
 *
 * Each case of the old function-level test is kept here through the editor:
 * - the attached project has its boundaries: the map draws its place;
 * - it serializes as the project it replaced and the saved snapshot moves to it: the status stays
 *   Saved and no write happens;
 * - a write in flight of the replaced project moves to it: the write lands and the status is Saved;
 * - unsavedSince stays null and the history stays empty: the status reads Saved and Undo is off;
 * - an older snapshot and a write of another project are left alone: in the other file.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import {
  type BundledGeographyId,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { expect, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { holdAutosave, runPendingAutosave, saveStatus } from '../test/autosave';
import { storedTitle } from '../test/chart-lock';
import { renameDocument } from '../test/document-menu';
import { holdChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { preview, type Studio } from '../test/visualize-step';

type Atlas = Record<string, unknown>;

/** Each mocked atlas module's content, empty until a case fills it, and the real atlas. */
const atlases = {
  world: { mocked: {} as Atlas, real: {} as Atlas },
};

vi.doMock('world-atlas/countries-50m.json', async (importOriginal) => {
  atlases.world.real = ((await importOriginal()) as { default: Atlas }).default;
  return { default: atlases.world.mocked };
});

/** A saved map of one set: its atlas module, place column, the place it colors at 2.6 and that region's name. */
interface SavedMap {
  set: BundledGeographyId;
  atlas: keyof typeof atlases;
  column: string;
  place: string;
  region: string;
}

const WORLD: SavedMap = {
  set: 'world-countries',
  atlas: 'world',
  column: 'Country',
  place: 'Japan',
  region: 'Japan',
};
const EUROPE: SavedMap = {
  set: 'europe-countries',
  atlas: 'world',
  column: 'Country',
  place: 'France',
  region: 'France',
};

/** `map` as a saved file holds it, with the placeholder boundaries and no set attached. */
function savedProject({ set, column, place }: SavedMap): StudioProject {
  const spec: GeoMapSpec = {
    type: 'map',
    data: [
      { [column]: place, Rate: 2.6 },
      { [column]: 'Atlantis', Rate: 1 },
    ],
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rates' },
  };
  return {
    ...newProject(spec),
    geography: { source: { kind: 'bundled', id: set }, match: { columns: [column] } },
  };
}

function button(studio: Studio, name: string) {
  return studio.getByRole('button', { name, exact: true });
}

function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

/** Opens `map` with its atlas emptied, so its boundaries fail to load, and waits for Try again. */
async function openFailedMap(map: SavedMap): Promise<Studio> {
  const { mocked } = atlases[map.atlas];
  for (const key of Object.keys(mocked)) delete mocked[key];
  const studio = await renderStudio({ project: savedProject(map) });
  await expect.element(button(studio, 'Try again')).toBeVisible();
  return studio;
}

/** Fills `map`'s atlas and presses Try again, then waits for the map to draw its place. */
async function loadBoundaries(studio: Studio, map: SavedMap) {
  Object.assign(atlases[map.atlas].mocked, atlases[map.atlas].real);
  await button(studio, 'Try again').click();
  await expect
    .element(preview(studio).getByRole('listitem', { name: `${map.region}: 2.60`, exact: true }))
    .toBeVisible();
}

test('Boundaries that load after a failed open draw the map, and the chart stays saved with nothing to undo', async () => {
  holdAutosave();
  const studio = await openFailedMap(WORLD);
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);

  await loadBoundaries(studio, WORLD);

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect.element(button(studio, 'Undo')).toBeDisabled();
});

test('A write in flight when the boundaries attach still marks the chart saved when it lands', async () => {
  holdAutosave();
  const studio = await openFailedMap(EUROPE);
  await renameDocument(studio, 'Renamed');
  const release = await holdChartWrites();
  await runPendingAutosave(studio);

  await loadBoundaries(studio, EUROPE);
  await release();

  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect.poll(() => storedTitle(openedChartId())).toBe('Renamed');
});
