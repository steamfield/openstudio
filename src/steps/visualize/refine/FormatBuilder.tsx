/** Number formatting rows for a quantitative axis. */
import {
  type ChartSpec,
  computeFieldFormatContext,
  defaultNumberFormatter,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
import { useState } from 'react';
import { encodingRows } from '../../../core/composition';
import { decimalsIn, numberFormatOf, parseNumberFormat } from '../../../core/number-format';
import type { TypedOperationCall } from '../../../core/operations/registry';
import { refineOf } from '../../../core/refine/controls';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Checkbox, Field, NumberField, TextField } from '../../../ui';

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
  const config = typeof channel?.axis === 'object' && channel.axis ? channel.axis : {};
  return config.format ?? channel?.format ?? '';
}

/** Edits precision, separators and affixes on one axis. @throws Error When chart transforms cannot prepare field values. */
export function FormatBuilder(props: AxisProps) {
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
      {refineOf(props.chart).some(({ operations }) => operations.includes('axis.setAffixes')) && (
        <AxisAffixes {...props} />
      )}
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
  const config = typeof channel?.axis === 'object' && channel.axis ? channel.axis : {};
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
  const values = axisValues(props);
  if (!values.length) return null;
  const channel = props.chart.encoding[props.axis];
  const config = typeof channel?.axis === 'object' && channel.axis ? channel.axis : {};
  const context = computeFieldFormatContext(values);
  const formatter =
    resolveNumberFormatter(formatOf(props), context) ?? defaultNumberFormatter(context);
  const shown = `${config.labelPrefix ?? ''}${formatter(values[0])}${config.labelSuffix ?? ''}`;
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
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string>();
  if (saved.project !== project || saved.value !== value) {
    setSaved({ project, value });
    setDraft(value);
    setError(undefined);
  }
  const commit = () => {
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
      <form
        noValidate
        className={width ? 'max-w-full' : 'w-full min-w-0'}
        onSubmit={(event) => {
          event.preventDefault();
          commit();
        }}
      >
        <TextField
          label={label}
          value={draft}
          onChange={setDraft}
          onBlur={commit}
          width={width}
          isMono={isMono}
        />
      </form>
    </Field>
  );
}
