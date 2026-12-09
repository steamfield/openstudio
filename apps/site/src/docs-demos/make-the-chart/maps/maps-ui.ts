/** The maps walkthrough's panel state, and the state each checkpoint names. Pure. */
import type { DemoCheckpoint } from '../../../demo/authoring';
import { MAPS_END_UI } from './maps-script';

/** Which Visualize tab shows, and whether the geography picker is open over it. */
export type MapsUi = { tab: 'chart-type' | 'refine'; picker: boolean };

export const START_UI: MapsUi = { tab: 'chart-type', picker: false };

/**
 * The panel state a checkpoint's `ui` names.
 * @throws {RangeError} For a key or value the walkthrough does not have.
 */
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): MapsUi {
  const next = { ...START_UI };
  for (const [key, value] of Object.entries(ui)) {
    if (key === 'step' && value === 'visualize') continue;
    if (key === 'tab' && (value === 'chart-type' || value === 'refine')) next.tab = value;
    else if (key === 'picker' && value === 'open') next.picker = true;
    else throw new RangeError(`The maps walkthrough's checkpoint has an unknown ${key}: ${value}.`);
  }
  return next;
}

export const END_UI = uiFromCheckpoint(MAPS_END_UI);
