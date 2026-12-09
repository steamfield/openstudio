/**
 * The maps walkthrough's script and the operations it plays: choose Choropleth map, confirm US
 * states in the picker, match the misspelled row with its near-match button, then color the map
 * in steps. Labels: TypeGallery, GeographyPicker, MatchSection and ScaleControls in apps/web.
 * Pure metadata: no React, renderer or boundary file.
 */
import { chapter, click, type DemoChapter, scrollWithin, settle } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';

export const MAPS_ID = 'docs/make-the-chart/maps';
export const MAPS_TITLE = 'Make a map';
/** The set the map is drawn on. */
export const MAP_SET = 'us-states';
/** The row the table spells wrong, so Match has a place to fix. */
export const MISSPELLED = 'Pennsylvnia';
/** The state it means, as the near-match button names it, and that state's FIPS code. */
export const MEANT = { name: 'Pennsylvania', featureId: '42' } as const;

export const CHOOSE_MAP: OperationCall = {
  name: 'chartType.choose',
  input: { type: 'choropleth', geography: MAP_SET },
};
export const USE_MEANT: OperationCall = {
  name: 'map.assignRegion',
  input: { place: MISSPELLED, featureId: MEANT.featureId },
};
/** What the editor sends when Steps is pressed: five steps with equal counts. */
export const STEPS: OperationCall = {
  name: 'map.setColorScale',
  input: { mode: 'stepped', method: 'quantile', classes: 5 },
};
export const MAPS_END_CALLS = [CHOOSE_MAP, USE_MEANT, STEPS] as const;
export const MAPS_END_UI = { step: 'visualize', tab: 'refine' } as const;
/** Refine's tabpanel, which scrolls; Match's button and Color's Scale sit below its fold. */
const REFINE = { role: 'tabpanel', name: 'Refine' } as const;
const SCALE = { role: 'radiogroup', name: 'Scale' } as const;

export const MAPS_SCRIPT: readonly DemoChapter[] = [
  chapter(
    'Choose Choropleth map under Tables and maps on the Chart type tab.',
    [click({ role: 'row', name: 'Choropleth map' }), settle()],
    { calls: [], ui: { step: 'visualize', tab: 'chart-type' } },
  ),
  chapter(
    'The picker counts the places each geography matches. US states matches 50 of 51, so press Use US states.',
    [click({ role: 'button', name: 'Use US states' }), settle()],
    { calls: [], ui: { step: 'visualize', tab: 'chart-type', picker: 'open' } },
  ),
  chapter(
    `Open Refine. Match lists ${MISSPELLED} under Not matched, and its state is gray on the map.`,
    [click({ role: 'tab', name: 'Refine' }), settle()],
    { calls: [CHOOSE_MAP], ui: { step: 'visualize', tab: 'chart-type' } },
  ),
  chapter(
    `Press Use ${MEANT.name} to match the misspelled row to its state.`,
    [
      scrollWithin(REFINE, { role: 'button', name: `Use ${MEANT.name}` }),
      click({ role: 'button', name: `Use ${MEANT.name}` }),
      settle(),
    ],
    { calls: [CHOOSE_MAP], ui: MAPS_END_UI },
  ),
  chapter(
    'Choose Steps in Scale to color the map in five steps with equal counts.',
    [scrollWithin(REFINE, SCALE), click({ role: 'radio', name: 'Steps', within: SCALE }), settle()],
    { calls: [CHOOSE_MAP, USE_MEANT], ui: MAPS_END_UI },
  ),
];

export const meta: DemoMeta = {
  title: MAPS_TITLE,
  chapters: MAPS_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
