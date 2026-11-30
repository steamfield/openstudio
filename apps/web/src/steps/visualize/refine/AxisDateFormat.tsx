/** Date formatting choices for temporal axes. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { axisConfigOf } from '@openstudio/core/refine/readers';
import { useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { AXIS_DATE_FORMATS } from './date-formats';

const OPTIONS = [
  { value: '__auto__', label: 'Automatic' },
  ...AXIS_DATE_FORMATS,
  { value: '__custom__', label: 'Custom format' },
];

/** Edits the date format on one axis. @throws Never. */
export function AxisDateFormat({ chart, axis }: { chart: ChartSpec; axis: 'x' | 'y' }) {
  const { applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [custom, setCustom] = useState(false);
  const [error, setError] = useState<{ project: typeof project; message: string } | null>(null);
  const channel = chart.encoding[axis];
  const config = axisConfigOf(channel);
  const format = config.format ?? channel?.format ?? '';
  const selected =
    custom || (format && !AXIS_DATE_FORMATS.some((item) => item.value === format))
      ? '__custom__'
      : format || '__auto__';
  const commit = (draft: string) => {
    if (draft === format) {
      setError(null);
      return;
    }
    const outcome = applyInDialog({ name: 'axis.setFormat', input: { axis, format: draft } });
    setError(outcome.ok ? null : { project, message: outcome.message });
  };
  return (
    <>
      <Field label="Date labels">
        <Select
          label="Date labels"
          options={OPTIONS}
          value={selected}
          onChange={(value) => {
            setCustom(value === '__custom__');
            if (value !== '__custom__') commit(value === '__auto__' ? '' : value);
          }}
        />
      </Field>
      {selected === '__custom__' && (
        <Field label="Date format" error={error?.project === project ? error.message : undefined}>
          <DraftTextField
            label="Date format"
            value={format}
            error={error?.project === project ? error.message : undefined}
            onCommit={commit}
            isMono
          />
        </Field>
      )}
    </>
  );
}
