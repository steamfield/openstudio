/** Renders the sections declared by the chart's derived type. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { formatRef, parseRef } from '@openstudio/core/chart-ref';
import type { RefineSection } from '@openstudio/core/chart-types/types';
import type { OperationName } from '@openstudio/core/operations/types';
import { refineOf } from '@openstudio/core/refine/controls';
import { useClearPart } from '../../../editor/canvas/useCanvasParts';
import { useEditor } from '../../../editor/EditorProvider';
import { SectionMarkContext } from '../../../ui';
import { changeSection } from '../change-section';
import { AreasSection } from './AreasSection';
import { AxisSection } from './AxisSection';
import { BarsSection } from './BarsSection';
import { ColorsSection } from './ColorsSection';
import { LabelsSection } from './LabelsSection';
import { LegendSection } from './LegendSection';
import { LinesSection } from './LinesSection';
import { RefineRowMarkContext } from './refine-mark';
import { refineTargetOf } from './refine-target';
import { SortingSection } from './SortingSection';

/** Shows only the declared controls, in section order. @throws Error When color resolution fails. */
export function RefineSections({ chart }: { chart: ChartSpec }) {
  const { state, dispatch } = useEditor();
  const clearPart = useClearPart();
  const sections = refineOf(chart);
  const refTarget = refineTargetOf(
    state.selectedPart ?? (state.markedChange?.ref ? parseRef(state.markedChange.ref) : null),
    chart,
    sections.map(({ section }) => section),
    sections,
  );
  const declared = state.markedChange
    ? changeSection(state.markedChange.operation, chart)?.section
    : undefined;
  const target = state.selectedPart || refTarget?.section === declared ? refTarget : null;
  const targetSection = state.selectedPart ? target?.section : declared;
  const mark = state.selectedPart
    ? {
        clearLabel: 'Clear the selection',
        onClear: clearPart,
        revealKey: formatRef(state.selectedPart),
      }
    : state.markedChange
      ? {
          clearLabel: 'Clear the mark',
          onClear: () => dispatch({ type: 'changeMarked', change: null }),
          revealKey: state.markedChange.key,
        }
      : null;
  return sections.map(({ section, operations }) => (
    <SectionMarkContext.Provider key={section} value={targetSection === section ? mark : null}>
      {section === 'axes' ? (
        <div>
          {(['x', 'y'] as const).map((axis) => (
            <SectionMarkContext.Provider
              key={axis}
              value={
                targetSection === 'axes' && (target?.section !== 'axes' || target.axis === axis)
                  ? mark
                  : null
              }
            >
              <AxisSection chart={chart} operations={operations} axis={axis} />
            </SectionMarkContext.Provider>
          ))}
        </div>
      ) : (
        <RefineRowMarkContext.Provider value={target?.section === 'colors' ? target.series : null}>
          <SectionBody chart={chart} operations={operations} section={section} />
        </RefineRowMarkContext.Provider>
      )}
    </SectionMarkContext.Provider>
  ));
}

function SectionBody({
  chart,
  operations,
  section,
}: {
  chart: ChartSpec;
  operations: readonly OperationName[];
  section: RefineSection;
}) {
  const hasCategories = [chart.encoding.x, chart.encoding.y].some(
    (channel) => channel?.type === 'nominal' || channel?.type === 'ordinal',
  );
  const props = { chart, operations };
  switch (section) {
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
}
