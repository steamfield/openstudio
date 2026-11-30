/** Width and stroke pattern controls in plotted series order. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { encodingRows } from '../../../core/composition';
import type { OperationName } from '../../../core/operations/types';
import { lineStyleOf, lineWidthOf } from '../../../core/refine/readers';
import { seriesNames } from '../../../core/series-style';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, NumberField, Section, Segmented } from '../../../ui';
import { LINE_STYLE_OPTIONS } from './chart-options';

/** Shows per-series settings, or one width for an ungrouped line. @throws Error When chart observations cannot be resolved. */
export function LinesSection({
  chart,
}: {
  chart: ChartSpec;
  operations: readonly OperationName[];
}) {
  const { apply } = useEditor();
  const names = seriesNames(chart, encodingRows(chart));
  const width = lineWidthOf(chart);
  return (
    <Section title="Lines" meta={names.length ? `${names.length} lines, ${width}px` : `${width}px`}>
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

function SeriesLine({ chart, name }: { chart: ChartSpec; name: string }) {
  const { apply } = useEditor();
  const ref = `series:${name}`;
  return (
    <Field label={name}>
      <div className="flex min-w-0 items-center gap-1 [&_label]:px-0.5">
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
        <Segmented
          label={`${name} line style`}
          options={LINE_STYLE_OPTIONS}
          value={lineStyleOf(chart, name)}
          onChange={(lineStyle) =>
            apply({ name: 'lines.setSeriesStyle', input: { ref, lineStyle } })
          }
        />
      </div>
    </Field>
  );
}
