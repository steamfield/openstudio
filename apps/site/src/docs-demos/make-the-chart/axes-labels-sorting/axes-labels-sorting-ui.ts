import type { DemoCheckpoint } from '../../../demo/authoring';
export type Section = 'none' | 'x' | 'y' | 'labels' | 'sorting';
export type AxesUi = { section: Section };
export const START_UI: AxesUi = { section: 'none' };
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): AxesUi {
  const section = ui.section ?? 'none';
  if (
    Object.keys(ui).some((key) => key !== 'section') ||
    !['none', 'x', 'y', 'labels', 'sorting'].includes(section)
  )
    throw new RangeError(
      `W9 checkpoint UI must name section none, x, y, labels or sorting: ${JSON.stringify(ui)}`,
    );
  return { section: section as Section };
}
