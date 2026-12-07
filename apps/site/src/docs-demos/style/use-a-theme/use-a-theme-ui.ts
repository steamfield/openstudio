import type { DemoCheckpoint } from '../../../demo/authoring';
import { TABS } from './use-a-theme';
export type ThemeUi = { tab: (typeof TABS)[number]['id'] };
export const START_UI: ThemeUi = { tab: 'refine' };
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): ThemeUi {
  const next = { ...START_UI };
  for (const [key, value] of Object.entries(ui)) {
    if (key === 'step' && value === 'visualize') continue;
    if (key === 'tab' && TABS.some(({ id }) => id === value)) next.tab = value as ThemeUi['tab'];
    else
      throw new RangeError(
        `W12 checkpoint has unknown ${key} “${value}”. Use step: visualize and a Visualize tab.`,
      );
  }
  return next;
}
