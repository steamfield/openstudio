import type { DemoCheckpoint } from '../../../demo/authoring';
export type ShapeUi = {
  dialog: boolean;
  column: string;
  op: string;
  value: string;
  recipeOpen: boolean;
};
export const START_UI: ShapeUi = {
  dialog: false,
  column: '',
  op: 'equals',
  value: '',
  recipeOpen: true,
};
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): ShapeUi {
  const next = { ...START_UI };
  for (const [key, value] of Object.entries(ui)) {
    if (key === 'step' && value === 'data') continue;
    if (key === 'dialog' && value === 'open') next.dialog = true;
    else if (key === 'column' && ['Date', 'Trips'].includes(value)) next.column = value;
    else if (key === 'op' && ['equals', 'gte'].includes(value)) next.op = value;
    else if (key === 'value') next.value = value;
    else throw new RangeError(`W6 checkpoint has unknown ${key}: ${value}.`);
  }
  return next;
}
