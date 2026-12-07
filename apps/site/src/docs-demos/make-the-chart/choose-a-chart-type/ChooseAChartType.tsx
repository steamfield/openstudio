import { WalkthroughIsland } from '../../../demo';
import { CHOOSE_TYPE_ID, CHOOSE_TYPE_TITLE } from './choose-a-chart-type';
import { type ChooseTypeOptions, useChooseChartType } from './use-choose-a-chart-type';
import '../../../demo/styles/demo-desk.css';
import '../../../demo/editor-look/editor-look.css';
export default function ChooseAChartType(options: ChooseTypeOptions) {
  return (
    <WalkthroughIsland
      demoId={CHOOSE_TYPE_ID}
      title={CHOOSE_TYPE_TITLE}
      {...useChooseChartType(options)}
    />
  );
}
