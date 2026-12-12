/**
 * A write of an older edit that lands after a map's boundaries attach leaves the newer edit
 * unsaved, so autosave writes it next: the attach moves only a saved snapshot or a write of the
 * project it replaced. Apart from `autosave-attach.browser.test.tsx` because a set that has
 * loaded stays loaded for the file, and this case needs the world boundaries to fail first.
 *
 * The world atlas module is mocked as an atlas with no countries, so opening the saved map fails,
 * then filled with the real atlas so Try again loads it and the open chart attaches it.
 */
import { expect, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { savedWorldMap } from '../steps/visualize/refine/map/fixtures/match-projects';
import { holdAutosave, runPendingAutosave, saveStatus } from '../test/autosave';
import { storedTitle } from '../test/chart-lock';
import { documentTrigger, renameDocument, typeDocumentName } from '../test/document-menu';
import { holdChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { preview, type Studio } from '../test/visualize-step';
import { whenVisible } from '../test/when-visible';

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

function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

test('A write of an older edit that lands after the attach does not mark the newer edit saved', async () => {
  holdAutosave();
  const studio = await renderStudio({ project: savedWorldMap() });
  await expect.element(button(studio, 'Try again')).toBeVisible();
  await renameDocument(studio, 'Renamed');
  const release = await holdChartWrites();
  await runPendingAutosave(studio);
  await typeDocumentName(studio, 'Renamed twice');
  // Committing the name arms a new debounce. Use immediate commands and a DOM
  // observation so no waiting element command advances it before the attach.
  const menuTrigger = documentTrigger(studio).element();
  if (!(menuTrigger instanceof HTMLButtonElement)) throw new Error('Expected the document button.');
  menuTrigger.click();
  await whenVisible(button(studio, 'Renamed twice, document menu'));
  expect(studio.getByRole('dialog').query()).toBeNull();
  expect(documentTrigger(studio).element()).toHaveAccessibleName('Renamed twice, document menu');
  const japan = preview(studio).getByRole('listitem', { name: 'Japan: 2.60', exact: true });
  const attached = whenVisible(japan);
  Object.assign(atlas, realAtlas);
  const retry = button(studio, 'Try again').element();
  if (!(retry instanceof HTMLButtonElement)) throw new Error('Expected the retry button.');
  retry.click();
  await attached;
  expect(japan.element()).toBeVisible();
  await release();

  expect(await storedTitle(openedChartId())).toBe('Renamed');
  // The storedTitle read above lets React render before this synchronous status check.
  expect(saveStatus(studio).element()).toMatchTextContent(/^Saving$/);
  await runPendingAutosave(studio);
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect.poll(() => storedTitle(openedChartId())).toBe('Renamed twice');
});
