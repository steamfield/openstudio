import type { DemoCheckpoint } from '../../../demo/authoring';
import { SHEETS } from './upload-a-file';

export type UploadFileUi = {
  screen: 'new' | 'data' | 'visualize';
  picker: boolean;
  sheet: string;
};
export const START_UI: UploadFileUi = { screen: 'new', picker: false, sheet: SHEETS[0].name };

export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): UploadFileUi {
  const next = { ...START_UI };
  for (const [key, value] of Object.entries(ui)) {
    if (key === 'step' && ['new', 'data', 'visualize'].includes(value))
      next.screen = value as UploadFileUi['screen'];
    else if (key === 'picker' && value === 'open') next.picker = true;
    else if (key === 'sheet' && SHEETS.some(({ name }) => name === value)) next.sheet = value;
    else throw new RangeError(`W3 has no checkpoint setting ${key}="${value}".`);
  }
  return next;
}
