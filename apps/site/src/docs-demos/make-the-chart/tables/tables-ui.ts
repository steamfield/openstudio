import type { DemoCheckpoint } from '../../../demo/authoring';
import { COLUMN } from './tables-script';
export type TablesUi = { tab: 'chart-type' | 'refine'; column: boolean; readingOpen: boolean };
export const START_UI: TablesUi = { tab: 'chart-type', column: false, readingOpen: true };
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): TablesUi {
  const next = { ...START_UI };
  for (const [key, value] of Object.entries(ui)) {
    if (key === 'step' && value === 'visualize') continue;
    if (key === 'tab' && (value === 'chart-type' || value === 'refine')) next.tab = value;
    else if (key === 'column' && value === COLUMN) next.column = true;
    else if (key === 'reading' && value === 'closed') next.readingOpen = false;
    else throw new RangeError(`W11 checkpoint has unknown ${key}: ${value}.`);
  }
  return next;
}
