/** Number formatting rows for a quantitative axis. */
import { type ChartSpec, computeFieldFormatContext } from '@opendata-ai/openchart-core';
import { encodingRows } from '@openstudio/core/composition';
import { decimalsIn, numberFormatOf, parseNumberFormat } from '@openstudio/core/number-format';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { OperationName } from '@openstudio/core/operations/types';
import { formatExample } from '@openstudio/core/refine/label-example';
import { axisConfigOf } from '@openstudio/core/refine/readers';
import { useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Checkbox, Field, NumberField } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';

type AxisProps = { chart: ChartSpec; axis: 'x' | 'y' };

function axisValues({ chart, axis }: AxisProps): number[] {
  const field = chart.encoding[axis]?.field;
  return encodingRows(chart).flatMap((row) => {
    const value = field ? row[field] : undefined;
    return typeof value === 'number' && Number.isFinite(value) ? [value] : [];
  });
}

function formatOf({ chart, axis }: AxisProps): string {
  const channel = chart.encoding[axis];
  const config = axisConfigOf(channel);
  return config.format ?? channel?.format ?? '';
}

/** Edits precision, separators and affixes on one axis. @throws Error When chart transforms cannot prepare field values. */
export function FormatBuilder(props: AxisProps & { operations: readonly OperationName[] }) {
  const [custom, setCustom] = useState(false);
  const format = formatOf(props);
  const parsed = parseNumberFormat(format);
  const isCustom = custom || (format !== '' && 'custom' in parsed);
  return (
    <>
      {isCustom ? (
        <FormatText
          label="Number format"
          value={format}
          isMono
          call={(format) => ({ name: 'axis.setFormat', input: { axis: props.axis, format } })}
          onApplied={(format) => {
            if (format === '') setCustom(false);
          }}
        />
      ) : (
        <BuilderPrecision {...props} />
      )}
      {props.chart.encoding[props.axis]?.stack !== 'normalize' &&
        props.operations.includes('axis.setAffixes') && <AxisAffixes {...props} />}
      <FormatExample {...props} />
      {!isCustom && (
        <div>
          <Button variant="text" onPress={() => setCustom(true)}>
            Write a custom format
          </Button>
        </div>
      )}
    </>
  );
}

function BuilderPrecision(props: AxisProps) {
  const { applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [error, setError] = useState<{ project: typeof project; message: string } | null>(null);
  const parsed = parseNumberFormat(formatOf(props));
  const precision = decimalsIn(axisValues(props));
  const fields =
    'custom' in parsed ? { decimals: precision, thousands: true, percent: false } : parsed;
  const commit = (format: string) => {
    const outcome = applyInDialog({ name: 'axis.setFormat', input: { axis: props.axis, format } });
    setError(outcome.ok ? null : { project, message: outcome.message });
  };
  return (
    <>
      <Field label="Decimals" error={error?.project === project ? error.message : undefined}>
        <NumberField
          label="Decimals"
          minValue={0}
          maxValue={6}
          step={1}
          value={'custom' in parsed ? null : fields.decimals}
          placeholder={String(precision)}
          onChange={(decimals) =>
            commit(decimals === null ? '' : numberFormatOf({ ...fields, decimals }))
          }
        />
      </Field>
      <Checkbox
        label="Thousands separator"
        value={fields.thousands}
        onChange={(thousands) => commit(numberFormatOf({ ...fields, thousands }))}
      />
    </>
  );
}

function AxisAffixes({ chart, axis }: AxisProps) {
  const channel = chart.encoding[axis];
  const config = axisConfigOf(channel);
  const prefix = config.labelPrefix ?? '';
  const suffix = config.labelSuffix ?? '';
  return (
    <>
      <FormatText
        label="Axis prefix"
        rowLabel="Prefix"
        value={prefix}
        width="short"
        call={(prefix) => ({ name: 'axis.setAffixes', input: { axis, prefix, suffix } })}
      />
      <FormatText
        label="Axis suffix"
        rowLabel="Suffix"
        value={suffix}
        width="short"
        call={(suffix) => ({ name: 'axis.setAffixes', input: { axis, prefix, suffix } })}
      />
    </>
  );
}

function FormatExample(props: AxisProps) {
  if (props.chart.encoding[props.axis]?.stack === 'normalize') return null;
  const values = axisValues(props);
  if (!values.length) return null;
  const channel = props.chart.encoding[props.axis];
  const config = axisConfigOf(channel);
  const context = computeFieldFormatContext(values);
  const shown = formatExample(
    values[0],
    formatOf(props),
    context,
    config.labelPrefix,
    config.labelSuffix,
  );
  return (
    <output className="type-caption block text-muted">
      In your data, {String(values[0])} is shown as{' '}
      <code className="type-data text-ink">{shown}</code>.
    </output>
  );
}

function FormatText({
  label,
  rowLabel = label,
  value,
  call,
  onApplied,
  isMono,
  width,
}: {
  label: string;
  rowLabel?: string;
  value: string;
  call(value: string): TypedOperationCall;
  onApplied?(value: string): void;
  isMono?: boolean;
  width?: 'short';
}) {
  const { state, applyInDialog } = useEditor();
  const project = state.history.present;
  const [saved, setSaved] = useState({ project, value });
  const [error, setError] = useState<string>();
  if (saved.project !== project || saved.value !== value) {
    setSaved({ project, value });
    setError(undefined);
  }
  const commit = (draft: string) => {
    if (draft === value) {
      setError(undefined);
      onApplied?.(draft);
      return;
    }
    const outcome = applyInDialog(call(draft));
    setError(outcome.ok ? undefined : outcome.message);
    if (outcome.ok) onApplied?.(draft);
  };
  return (
    <Field label={rowLabel} error={error}>
      <DraftTextField
        label={label}
        value={value}
        error={error}
        commitUnchanged
        onCommit={commit}
        width={width}
        isMono={isMono}
      />
    </Field>
  );
}
