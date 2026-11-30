/** Renders the controls for one chart axis. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import type { OperationName } from '../../../core/operations/types';
import { zeroBaselineValue } from '../../../core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Checkbox, Field, NumberField, Section, Segmented, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { AxisDateFormat } from './AxisDateFormat';
import { AxisRangeField } from './AxisRangeField';
import { AxisScaleRows } from './AxisScaleRows';
import { axisSummary } from './axis-summary';
import { GRID_OPTIONS, ZERO_BASELINE_OPTIONS } from './chart-options';
import { FormatBuilder } from './FormatBuilder';

/** Props for {@link AxisSection}. @throws Never. */
export interface AxisSectionProps {
  /** The chart whose axis this is. */
  chart: ChartSpec;
  /** Operations declared for this section. */
  operations?: readonly OperationName[];
  /** Which channel: x is "Horizontal axis", y is "Vertical axis". */
  axis: 'x' | 'y';
}

/** The section for one axis. @throws Error When chart transforms cannot prepare categories. */
export function AxisSection({
  chart,
  axis,
  operations = [],
}: AxisSectionProps): JSX.Element | null {
  const { state } = useEditor();
  const [invalid, setInvalid] = useState(false);
  if (!chart.encoding[axis]) return null;
  return (
    <Section
      title={axis === 'x' ? 'Horizontal axis' : 'Vertical axis'}
      meta={axisSummary(chart, axis, state.drawnTicks[axis], invalid)}
    >
      <AxisIdentity chart={chart} axis={axis} />
      {chart.encoding[axis]?.type === 'quantitative' && operations.includes('axis.setRange') && (
        <AxisRangeField chart={chart} axis={axis} onInvalid={setInvalid} />
      )}
      <AxisGridRows chart={chart} axis={axis} operations={operations} />
      <AxisScaleRows chart={chart} axis={axis} operations={operations} />
      {operations.includes('axis.setFormat') && chart.encoding[axis]?.type === 'quantitative' && (
        <FormatBuilder chart={chart} axis={axis} />
      )}
      {operations.includes('axis.setFormat') && chart.encoding[axis]?.type === 'temporal' && (
        <AxisDateFormat chart={chart} axis={axis} />
      )}
      {axis === 'y' && operations.includes('axis.swap') && <AxisSwap chart={chart} />}
    </Section>
  );
}

function AxisIdentity({ chart, axis }: AxisSectionProps) {
  const { apply } = useEditor();
  const channel = chart.encoding[axis];
  if (!channel) return null;
  const name = axis.toUpperCase();
  const config = typeof channel.axis === 'object' && channel.axis ? channel.axis : {};

  return (
    <>
      <Field label="Title">
        <DraftTextField
          label={`${name} axis title`}
          value={config.title ?? ''}
          onCommit={(title) => apply({ name: 'axis.setTitle', input: { axis, title } })}
        />
      </Field>
      <Checkbox
        label="Show axis"
        value={channel.axis !== false && channel.axis !== null}
        onChange={(shown) => apply({ name: 'axis.setShown', input: { axis, shown } })}
      />
    </>
  );
}

function AxisGridRows({ chart, axis, operations = [] }: AxisSectionProps) {
  const { apply, state } = useEditor();
  const channel = chart.encoding[axis];
  if (!channel) return null;
  const config = typeof channel.axis === 'object' && channel.axis ? channel.axis : {};
  const numeric = channel.type === 'quantitative';
  return (
    <>
      {numeric && (
        <Field label="Baseline">
          <Select
            label="Zero baseline"
            options={ZERO_BASELINE_OPTIONS}
            value={zeroBaselineValue(channel)}
            onChange={(choice) => apply({ name: 'axis.setZeroBaseline', input: { axis, choice } })}
          />
        </Field>
      )}
      {numeric && operations.includes('axis.setTickCount') && (
        <Field label="Ticks">
          <NumberField
            label="Number of ticks"
            minValue={2}
            maxValue={20}
            step={1}
            value={config.tickCount ?? null}
            placeholder={state.drawnTicks[axis] && String(state.drawnTicks[axis].count)}
            onChange={(count) => apply({ name: 'axis.setTickCount', input: { axis, count } })}
          />
        </Field>
      )}
      {operations.includes('axis.setGrid') && (
        <Field label="Grid">
          <Segmented
            label="Grid"
            options={GRID_OPTIONS}
            value={config.grid === undefined ? 'auto' : config.grid ? 'on' : 'off'}
            onChange={(choice) => apply({ name: 'axis.setGrid', input: { axis, choice } })}
          />
        </Field>
      )}
    </>
  );
}

function AxisSwap({ chart }: { chart: ChartSpec }) {
  const { apply } = useEditor();
  const name = (axis: 'x' | 'y') => {
    const channel = chart.encoding[axis];
    const config = typeof channel?.axis === 'object' && channel.axis ? channel.axis : {};
    return config.title ?? channel?.title ?? channel?.field;
  };
  return (
    <div className="grid gap-1">
      <div>
        <Button onPress={() => apply({ name: 'axis.swap', input: {} })}>Swap axes</Button>
      </div>
      <p className="type-caption text-muted">
        {name('x')} is across and {name('y')} is up. Swapping exchanges X and Y in Columns.
      </p>
    </div>
  );
}
