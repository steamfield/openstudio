/** Optional logarithmic scales and explicit intervals on number axes. */

import { axisConfigOf } from '@openstudio/core/refine/readers';
import { useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, NumberField } from '../../../ui';
import { shareAxis } from '../axis-units';
import type { AxisSectionProps } from './AxisSection';

/** Shows only the number-scale operations declared by this chart type. @throws Never. */
export function AxisScaleRows({ chart, axis, operations = [] }: AxisSectionProps) {
  if (chart.encoding[axis]?.type !== 'quantitative') return null;
  return (
    <>
      {operations.includes('axis.setScaleType') && <LogScaleField chart={chart} axis={axis} />}
      {operations.includes('axis.setTickStep') && <TickIntervalField chart={chart} axis={axis} />}
    </>
  );
}

function LogScaleField({ chart, axis }: AxisSectionProps) {
  const { applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [error, setError] = useState<{ project: typeof project; message: string } | null>(null);
  if (error && error.project !== project) setError(null);
  return (
    <Field label="Scale" error={error?.message}>
      <Checkbox
        label="Log scale"
        value={chart.encoding[axis]?.scale?.type === 'log'}
        onChange={(on) => {
          const outcome = applyInDialog({
            name: 'axis.setScaleType',
            input: { axis, type: on ? 'log' : 'linear' },
          });
          setError(outcome.ok ? null : { project, message: outcome.message });
        }}
      />
    </Field>
  );
}

function TickIntervalField({ chart, axis }: AxisSectionProps) {
  const { applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [refused, setRefused] = useState<{
    project: typeof project;
    step: number | null;
    message: string;
  } | null>(null);
  if (refused && refused.project !== project) setRefused(null);
  const step = axisConfigOf(chart.encoding[axis]).tickStep;
  return (
    <Field label="Tick interval" error={refused?.message}>
      <NumberField
        label="Tick interval"
        percent={shareAxis(chart, axis)}
        value={refused ? refused.step : typeof step === 'number' ? step : null}
        onChange={(step) => {
          const outcome = applyInDialog({ name: 'axis.setTickStep', input: { axis, step } });
          setRefused(outcome.ok ? null : { project, step, message: outcome.message });
        }}
      />
    </Field>
  );
}
