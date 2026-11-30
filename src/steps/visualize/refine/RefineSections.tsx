/** Renders the sections declared by the chart's derived type. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { refineOf } from '../../../core/refine/controls';
import { AreasSection } from './AreasSection';
import { AxisSection } from './AxisSection';
import { BarsSection } from './BarsSection';
import { ColorsSection } from './ColorsSection';
import { LabelsSection } from './LabelsSection';
import { LegendSection } from './LegendSection';
import { LinesSection } from './LinesSection';
import { SortingSection } from './SortingSection';

/** Shows only the declared controls, in section order. @throws Error When color resolution fails. */
export function RefineSections({ chart }: { chart: ChartSpec }) {
  const hasCategories = [chart.encoding.x, chart.encoding.y].some(
    (channel) => channel?.type === 'nominal' || channel?.type === 'ordinal',
  );
  return refineOf(chart).map(({ section, operations }) => {
    const props = { chart, operations };
    switch (section) {
      case 'axes':
        return (
          <div key={section}>
            <AxisSection {...props} axis="x" />
            <AxisSection {...props} axis="y" />
          </div>
        );
      case 'colors':
        return <ColorsSection key={section} {...props} />;
      case 'labels':
        return <LabelsSection key={section} {...props} />;
      case 'areas':
        return <AreasSection key={section} {...props} />;
      case 'bars':
        return <BarsSection key={section} {...props} />;
      case 'lines':
        return <LinesSection key={section} {...props} />;
      case 'sorting':
        return hasCategories ? <SortingSection key={section} {...props} /> : null;
      case 'legend':
        return <LegendSection key={section} {...props} />;
      default:
        return null;
    }
  });
}
