import type { DemoCheckpoint } from '../../../demo/authoring';
import type { DesignQuestion } from '../../../lib/studio-chart-gallery';
export type ChooseTypeUi = {
  tab: 'chart-type' | 'refine' | 'annotate' | 'layout';
  question?: DesignQuestion;
};
export const START_UI: ChooseTypeUi = { tab: 'refine' };
export function uiFromCheckpoint(ui: DemoCheckpoint['ui'] = {}): ChooseTypeUi {
  return {
    tab: ['chart-type', 'annotate', 'layout'].includes(ui.tab)
      ? (ui.tab as ChooseTypeUi['tab'])
      : 'refine',
    question: ['comparison', 'change', 'distribution', 'composition', 'relationships'].includes(
      ui.question,
    )
      ? (ui.question as DesignQuestion)
      : undefined,
  };
}
