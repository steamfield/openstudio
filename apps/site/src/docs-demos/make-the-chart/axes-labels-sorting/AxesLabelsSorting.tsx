import { WalkthroughIsland } from '../../../demo';
import { AXES_ID, AXES_TITLE } from './axes-labels-sorting';
import { type AxesOptions, useAxesLabelsSorting } from './use-axes-labels-sorting';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
export default function AxesLabelsSorting(options: AxesOptions) {
  return (
    <WalkthroughIsland demoId={AXES_ID} title={AXES_TITLE} {...useAxesLabelsSorting(options)} />
  );
}
