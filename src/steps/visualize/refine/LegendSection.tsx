/** Legend placement and visibility controls. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { markOf } from '../../../core/chart-type';
import { encodingRows } from '../../../core/composition';
import type { OperationName } from '../../../core/operations/types';
import { legendPositionOf, legendShownOf } from '../../../core/refine/legend-label-controls';
import { endpointLabelsValue } from '../../../core/refine/readers';
import { seriesNames } from '../../../core/series-style';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Segmented } from '../../../ui';

const POSITIONS = [
  { value: 'auto', label: 'Automatic' },
  { value: 'top', label: 'Top' },
  { value: 'right', label: 'Right' },
  { value: 'bottom', label: 'Bottom' },
] as const;
const EXTRA_POSITIONS = [
  { value: 'top-left', label: 'Top left' },
  { value: 'bottom-right', label: 'Bottom right' },
  { value: 'inline', label: 'Inline' },
] as const;
const SHOWN = [
  { value: 'auto', label: 'Automatic' },
  { value: 'on', label: 'Shown' },
  { value: 'off', label: 'Hidden' },
] as const;

/** Shows the legend's authored placement and visibility. @throws Never. */
export function LegendSection({
  chart,
  operations,
}: {
  chart: ChartSpec;
  operations: readonly OperationName[];
}) {
  const { apply } = useEditor();
  const position = legendPositionOf(chart);
  const shown = legendShownOf(chart);
  const positions = [
    ...POSITIONS,
    ...EXTRA_POSITIONS.filter((option) => option.value === position),
  ];
  const meta =
    shown === 'off' ? 'Hidden' : positions.find((option) => option.value === position)?.label;
  const hasEndpoints =
    ['line', 'area'].includes(markOf(chart)) &&
    seriesNames(chart, encodingRows(chart)).length > 0 &&
    endpointLabelsValue(chart) !== 'off';
  return (
    <Section title="Legend" meta={meta}>
      {operations.includes('legend.setPosition') && (
        <Field label="Position" layout="stack">
          <div className="w-full [&>div]:flex [&>div]:flex-wrap [&>div>label]:min-h-control [&>div>label]:grow [&>div>label]:justify-center">
            <Segmented
              label="Legend position"
              options={positions}
              value={position}
              onChange={(position) => apply({ name: 'legend.setPosition', input: { position } })}
            />
          </div>
        </Field>
      )}
      {operations.includes('legend.setShown') && (
        <Field label="Show" layout="stack">
          <Segmented
            label="Legend shown"
            options={SHOWN}
            value={shown}
            onChange={(choice) => apply({ name: 'legend.setShown', input: { choice } })}
          />
        </Field>
      )}
      {hasEndpoints && shown === 'auto' && (
        <p className="type-caption text-muted">Hidden while endpoint labels name the lines.</p>
      )}
    </Section>
  );
}
