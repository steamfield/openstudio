/** Renders the controls for one chart axis. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { OperationName } from '@openstudio/core/operations/types';
import { axisConfigOf, zeroBaselineValue } from '@openstudio/core/refine/readers';
import { type JSX, useState } from 'react';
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
        <FormatBuilder chart={chart} axis={axis} operations={operations} />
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
  const config = axisConfigOf(channel);

  return (
    <>
      <Field label="Title">
        <DraftTextField
          label={`${name} axis title`}
          value={config.title ?? ''}
          operation={(title) => ({ name: 'axis.setTitle', input: { axis, title } })}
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
  const { apply, applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [refused, setRefused] = useState<{
    project: typeof project;
    count: number | null;
    message: string;
  } | null>(null);
  if (refused && refused.project !== project) setRefused(null);
  const channel = chart.encoding[axis];
  if (!channel) return null;
  const config = axisConfigOf(channel);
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
        <Field label="Ticks" error={refused?.message}>
          <NumberField
            label="Number of ticks"
            value={refused ? refused.count : (config.tickCount ?? null)}
            placeholder={state.drawnTicks[axis] && String(state.drawnTicks[axis].count)}
            onChange={(count) => {
              const outcome = applyInDialog({ name: 'axis.setTickCount', input: { axis, count } });
              setRefused(outcome.ok ? null : { project, count, message: outcome.message });
            }}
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
    const config = axisConfigOf(channel);
    return (config.title ?? channel?.title) || channel?.field;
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
