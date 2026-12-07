/**
 * W1 "Make your first chart" as an island: the docs walkthrough around the
 * hook's parts. The page wraps it in `Walkthrough.astro`, which lists the
 * chapter stills this reads.
 */
import { WalkthroughIsland } from '../../demo/react/WalkthroughIsland';
import { FIRST_CHART_ID, FIRST_CHART_TITLE } from './first-chart';
import { type FirstChartOptions, useFirstChart } from './use-first-chart';
import '../../demo/styles/demo-desk.css';
import '../../demo/editor-look/editor-look.css';

export default function FirstChart(options: FirstChartOptions) {
  return (
    <WalkthroughIsland
      demoId={FIRST_CHART_ID}
      title={FIRST_CHART_TITLE}
      {...useFirstChart(options)}
    />
  );
}

export { useFirstChart };
