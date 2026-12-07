import type { DemoCheckpoint } from '../../../demo/authoring';
import { START_UI } from './embed-on-your-site';
export type Ui = { step: 'publish'; address: string; code: 'responsive' | 'iframe' };
export function uiFromCheckpoint(ui: DemoCheckpoint['ui']): Ui {
  return {
    step: 'publish',
    address: ui?.address ?? START_UI.address,
    code: ui?.code === 'iframe' ? 'iframe' : 'responsive',
  };
}
