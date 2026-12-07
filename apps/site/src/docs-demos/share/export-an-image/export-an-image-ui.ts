import type { DemoCheckpoint } from '../../../demo/authoring';
import type { ImageOptions } from '../../../lib/studio-image';
export type Ui = {
  step: 'visualize' | 'publish';
  format: 'png' | 'svg' | 'jpg' | 'webp';
  size: Exclude<ImageOptions['size']['preset'], 'custom'>;
  chartOnly: boolean;
};
export function uiFromCheckpoint(ui: DemoCheckpoint['ui']): Ui {
  return {
    step: ui?.step === 'publish' ? 'publish' : 'visualize',
    format:
      ui?.format === 'svg' || ui?.format === 'jpg' || ui?.format === 'webp' ? ui.format : 'png',
    size: ['phone', 'tablet', 'desktop', 'social', 'square'].includes(ui?.size ?? '')
      ? (ui!.size as Ui['size'])
      : 'chart',
    chartOnly: ui?.chartOnly === 'true',
  };
}
