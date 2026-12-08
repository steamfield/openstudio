/** UI checkpoints hold no chart data or renderer imports. */
import type { DemoCheckpoint } from '../../../demo/authoring';
import { STORY_SERIES, VISUALIZE_TABS } from './highlight-and-color';

export type TabId = (typeof VISUALIZE_TABS)[number]['id'];
export type HighlightUi = { tab: TabId; colorsOpen: boolean; selected: string | null };
export const START_UI: HighlightUi = { tab: 'chart-type', colorsOpen: true, selected: null };

export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): HighlightUi {
  const next = { ...START_UI };
  for (const [key, value] of Object.entries(ui)) {
    if (key === 'step' && value === 'visualize') continue;
    if (key === 'tab' && VISUALIZE_TABS.some(({ id }) => id === value)) next.tab = value as TabId;
    else if (key === 'selected' && value === STORY_SERIES) next.selected = value;
    else throw new RangeError(`W8 has an unknown checkpoint UI value: ${key}="${value}".`);
  }
  return next;
}
