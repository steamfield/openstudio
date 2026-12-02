/** Width and stroke pattern controls in plotted series order. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { formatRef } from '@openstudio/core/chart-ref';
import { encodingRows } from '@openstudio/core/composition';
import type { OperationName } from '@openstudio/core/operations/types';
import { lineStyleOf, lineWidthOf } from '@openstudio/core/refine/readers';
import { seriesNames } from '@openstudio/core/series-style';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, NumberField, Section, Segmented, Select } from '../../../ui';
import { LINE_STYLE_OPTIONS } from './chart-options';

/** Shows per-series settings, or one width for an ungrouped line. @throws Error When chart observations cannot be resolved. */
export function LinesSection({
  chart,
  operations,
}: {
  chart: ChartSpec;
  operations: readonly OperationName[];
}) {
  const { apply } = useEditor();
  const names = seriesNames(chart, encodingRows(chart));
  const width = lineWidthOf(chart);
  return (
    <Section title="Lines" meta={names.length ? `${names.length} lines, ${width}px` : `${width}px`}>
      <LineChoices chart={chart} operations={operations} />
      {names.length ? (
        names.map((name) => <SeriesLine key={name} chart={chart} name={name} />)
      ) : (
        <Field label="Width">
          <NumberField
            label="Line width"
            unit="px"
            minValue={0.5}
            maxValue={8}
            step={0.5}
            value={width}
            isRequired
            onChange={(width) => {
              if (width !== null) apply({ name: 'lines.setWidth', input: { width } });
            }}
          />
        </Field>
      )}
    </Section>
  );
}

function LineChoices({
  chart,
  operations,
}: {
  chart: ChartSpec;
  operations: readonly OperationName[];
}) {
  const { apply } = useEditor();
  const mark =
    typeof chart.mark === 'object' && chart.mark.type === 'line' ? chart.mark : undefined;
  return (
    <>
      {operations.includes('lines.setInterpolation') && (
        <Field label="Shape">
          <Segmented
            label="Line shape"
            options={[
              { value: 'monotone', label: 'Smooth' },
              { value: 'linear', label: 'Straight' },
              { value: 'step', label: 'Steps' },
            ]}
            value={
              mark?.interpolate === 'linear' || mark?.interpolate === 'step'
                ? mark.interpolate
                : 'monotone'
            }
            onChange={(curve) => apply({ name: 'lines.setInterpolation', input: { curve } })}
          />
        </Field>
      )}
      {operations.includes('lines.setPoints') && (
        <Field label="Points">
          <Segmented
            label="Points"
            options={[
              { value: 'none', label: 'None' },
              { value: 'all', label: 'All' },
              { value: 'endpoints', label: 'Ends' },
            ]}
            value={
              mark?.point === true ? 'all' : mark?.point === 'endpoints' ? 'endpoints' : 'none'
            }
            onChange={(choice) => apply({ name: 'lines.setPoints', input: { choice } })}
          />
        </Field>
      )}
    </>
  );
}

function SeriesLine({ chart, name }: { chart: ChartSpec; name: string }) {
  const { apply } = useEditor();
  const ref = formatRef({ kind: 'series', name });
  return (
    <Field label={name}>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <div className="w-16 shrink-0">
          <NumberField
            label={`${name} line width`}
            unit="px"
            minValue={0.5}
            maxValue={8}
            step={0.5}
            value={lineWidthOf(chart, name)}
            isRequired
            onChange={(strokeWidth) => {
              if (strokeWidth !== null)
                apply({ name: 'lines.setSeriesStyle', input: { ref, strokeWidth } });
            }}
          />
        </div>
        <div className="min-w-0 flex-1">
          <Select
            label={`${name} line style`}
            options={LINE_STYLE_OPTIONS}
            value={lineStyleOf(chart, name)}
            onChange={(lineStyle) =>
              apply({ name: 'lines.setSeriesStyle', input: { ref, lineStyle } })
            }
          />
        </div>
      </div>
    </Field>
  );
}
