/**
 * W1's editor UI apart from the project: which screen shows, the Visualize
 * tab, whether the reader closed Refine › Colors and what sits in the paste box. A
 * checkpoint's `ui` record names these as strings; `uiFromCheckpoint` reads
 * it and refuses anything it doesn't know, naming the key and value.
 */
import type { DemoCheckpoint } from '../../demo/authoring';
import { EDITOR_STEPS, FIRST_CHART_TSV, VISUALIZE_TABS } from './first-chart';

export type ScreenId = 'charts' | 'new' | (typeof EDITOR_STEPS)[number]['id'];
export type TabId = (typeof VISUALIZE_TABS)[number]['id'];

export type FirstChartUi = {
  screen: ScreenId;
  tab: TabId;
  colorsOpen: boolean;
  pasted: string;
};

/** The script's start: the chart list, with nothing pasted. */
export const START_UI: FirstChartUi = {
  screen: 'charts',
  // A chart made from a paste opens Visualize on Refine (apps/web/src/editor/state/state.ts).
  tab: 'refine',
  // Inspector sections start expanded (apps/web/src/ui/Section.tsx:101).
  colorsOpen: true,
  pasted: '',
};

const SCREENS: readonly string[] = ['charts', 'new', ...EDITOR_STEPS.map(({ id }) => id)];
const TABS: readonly string[] = VISUALIZE_TABS.map(({ id }) => id);

/** True on the editor's own steps, where the chart shows. */
export function inEditor(screen: ScreenId): boolean {
  return screen !== 'charts' && screen !== 'new';
}

function oneOf<T extends string>(key: string, value: string, known: readonly string[]): T {
  if (!known.includes(value))
    throw new RangeError(
      `W1's checkpoint ui has ${key} "${value}"; use one of ${known.join(', ')}.`,
    );
  return value as T;
}

/**
 * The UI a checkpoint names: `step`, `tab` and `paste: 'sample'`;
 * anything left out keeps the start's value.
 * @throws {RangeError} A key or value W1 doesn't know.
 */
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): FirstChartUi {
  const next = { ...START_UI };
  for (const [key, value] of Object.entries(ui)) {
    if (key === 'step') next.screen = oneOf<ScreenId>(key, value, SCREENS);
    else if (key === 'tab') next.tab = oneOf<TabId>(key, value, TABS);
    else if (key === 'paste') next.pasted = oneOf(key, value, ['sample']) && FIRST_CHART_TSV;
    else
      throw new RangeError(
        `W1's checkpoint ui has an unknown key "${key}"; use step, tab or paste.`,
      );
  }
  return next;
}
