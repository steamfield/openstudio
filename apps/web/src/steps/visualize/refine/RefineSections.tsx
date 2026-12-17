/** Renders the sections declared by the chart's derived type. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type ChartRef, formatRef } from '@openstudio/core/chart-ref';
import type { RefineSection } from '@openstudio/core/chart-types/types';
import type { OperationName } from '@openstudio/core/operations/types';
import { refineOf } from '@openstudio/core/refine/controls';
import { useClearPart } from '../../../editor/canvas/useCanvasParts';
import type { ChangeSection } from '../../../editor/change-section';
import { useEditor } from '../../../editor/EditorProvider';
import { markTargetOf } from '../../../editor/state/selected-mark';
import { optionalChartRef } from '../../../shared/optional-chart-ref';
import { type SectionMark, SectionMarkContext } from '../../../ui';
import { useChangeMark } from '../useChangeMark';
import { AreasSection } from './AreasSection';
import { AxisSection } from './AxisSection';
import { BarsSection } from './BarsSection';
import { ColorsSection } from './ColorsSection';
import { LabelsSection } from './LabelsSection';
import { LegendSection } from './LegendSection';
import { LinesSection } from './LinesSection';
import { RefineRowMarkContext } from './refine-mark';
import { type RefineTarget, refineTargetOf } from './refine-target';
import { SortingSection } from './SortingSection';

/** Where one mark lands: its section, the axis or series row inside it, and the mark itself. */
interface Placement {
  section: ChangeSection | undefined;
  target: RefineTarget | null;
  mark: SectionMark;
}

/** The axis a placement on the axes section marks; without a named axis, the vertical one. */
function axisOf({ target }: Placement): 'x' | 'y' {
  return target?.section === 'axes' ? target.axis : 'y';
}

/**
 * Shows only the declared controls, in section order. A change mark wins over the canvas selection
 * on the section it names: the two only meet when the assistant changes something while a part is
 * selected, and the selection keeps its mark everywhere else.
 * @throws Error When color resolution fails.
 */
export function RefineSections({ chart }: { chart: ChartSpec }) {
  const { state, dispatch, route, previewRef } = useEditor();
  const { section: declared, ref: changeRef, mark: changeMark } = useChangeMark();
  const clearPart = useClearPart();
  const sections = refineOf(chart);
  const targetOf = (ref: ChartRef | null) =>
    refineTargetOf(
      ref,
      chart,
      sections.map(({ section }) => section),
      sections,
    );
  const selected = state.selectedPart;
  const focus = route.name === 'visualize' && route.tab === 'refine' ? state.focusRequest : null;
  const changeTarget = changeMark && changeRef ? targetOf(optionalChartRef(changeRef)) : null;
  const selectedTarget = selected ? targetOf(selected) : null;
  const placements: Placement[] = [];
  if (changeMark)
    placements.push({
      section: declared,
      target: changeTarget?.section === declared ? changeTarget : null,
      mark: changeMark,
    });
  if (selected)
    placements.push({
      section: selectedTarget?.section,
      target: selectedTarget,
      mark: {
        clearLabel: 'Clear the selection',
        onClear: clearPart,
        revealKey: formatRef(selected),
        focus: focus
          ? {
              ...focus,
              selectText: selected.kind !== 'series',
              onHandled: () => {
                dispatch({ type: 'focusRequestHandled', key: focus.key });
                // A legend entry can redraw during its click. With no editable color row,
                // return focus to the selected series on the chart after that redraw.
                if (selectedTarget?.section === 'colors' && selectedTarget.series === null)
                  previewRef.current?.focus();
              },
            }
          : undefined,
      },
    });
  // A clicked bar of a one-color chart selects no named series, so its mark opens Colors itself.
  const clicked = !selected && state.selectedMark && markTargetOf(chart, state.selectedMark);
  if (clicked)
    placements.push({
      section: 'colors',
      target: null,
      mark: {
        clearLabel: 'Clear the selection',
        onClear: clearPart,
        revealKey: `mark:${clicked.field}:${clicked.category}`,
      },
    });
  const markOf = (section: RefineSection, axis?: 'x' | 'y') =>
    placements.find(
      (placement) =>
        placement.section === section && (axis === undefined || axisOf(placement) === axis),
    )?.mark ?? null;
  const series = placements.find(({ target }) => target?.section === 'colors')?.target ?? null;
  return sections.map(({ section, operations }) => (
    <SectionMarkContext.Provider key={section} value={markOf(section)}>
      {section === 'axes' ? (
        <div>
          {(['x', 'y'] as const).map((axis) => (
            <SectionMarkContext.Provider key={axis} value={markOf('axes', axis)}>
              <AxisSection chart={chart} operations={operations} axis={axis} />
            </SectionMarkContext.Provider>
          ))}
        </div>
      ) : (
        <RefineRowMarkContext.Provider value={series?.section === 'colors' ? series.series : null}>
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
