import type { DemoCheckpoint } from '../../../demo/authoring';
import { PASTE_TABLE_TSV } from './paste-a-table';

export type PasteTableUi = {
  step: 'data' | 'visualize';
  open: boolean;
  pasted: string;
  mode: 'new' | 'replace';
  mapping: Record<string, string>;
};
export const START_UI: PasteTableUi = {
  step: 'data',
  open: false,
  pasted: '',
  mode: 'replace',
  mapping: {},
};
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): PasteTableUi {
  const next = { ...START_UI, mapping: {} };
  for (const [key, value] of Object.entries(ui)) {
    if (key === 'step' && (value === 'data' || value === 'visualize')) next.step = value;
    else if (key === 'dialog' && value === 'import') next.open = true;
    else if (key === 'paste' && value === 'sample') next.pasted = PASTE_TABLE_TSV;
    else if (key === 'mode' && value === 'replace') next.mode = value;
    else if (key === 'Trips' && value === 'Rides') next.mapping = { Trips: value };
    else throw new RangeError(`W2 checkpoint has unknown UI ${key}: ${value}.`);
  }
  return next;
}
