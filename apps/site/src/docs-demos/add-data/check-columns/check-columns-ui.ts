import type { DemoCheckpoint } from '../../../demo/authoring';

export type CheckColumnsUi = { card: string | null };
export const START_UI: CheckColumnsUi = { card: null };
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): CheckColumnsUi {
  for (const [key, value] of Object.entries(ui))
    if (key !== 'step' || value !== 'data')
      throw new RangeError(`W5 checkpoint has ${key} "${value}"; use step "data".`);
  return { ...START_UI };
}
