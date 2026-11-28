import type { ChartSpec, Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { encodingFields, encodingRows, fieldChannel } from '../../../core/composition';
import { Checkbox, Field, Section, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { fieldOptions } from '../../field-options';
import { withZeroBaseline, ZERO_BASELINE_OPTIONS, zeroBaselineValue } from './chart-options';
import { NumberFormatSelect } from './NumberFormatSelect';

/**
 * One axis of a chart: Section "Horizontal axis" for x or "Vertical axis" for y.
 * Every change goes out as a whole encoding through `onEncoding`.
 */

/** Props for {@link AxisSection}. */
export interface AxisSectionProps {
  /** The chart whose axis this is. */
  chart: ChartSpec;
  /** Which channel: x is "Horizontal axis", y is "Vertical axis". */
  axis: 'x' | 'y';
  /** Proposes the edited encoding; ChartRefine guards and commits it. */
  onEncoding(encoding: Encoding): void;
}

/** The section for one axis. */
export function AxisSection({ chart, axis, onEncoding }: AxisSectionProps): JSX.Element | null {
  const channel = chart.encoding[axis];
  if (!channel) return null;
  const name = axis.toUpperCase();
  const config = typeof channel.axis === 'object' && channel.axis ? channel.axis : {};
  const fields = encodingFields(chart);
  const options = fieldOptions(encodingRows(chart), chart.fields, fields);
  const setChannel = (next: EncodingChannel) => onEncoding({ ...chart.encoding, [axis]: next });
  const isRange =
    axis === 'x' && (typeof chart.mark === 'string' ? chart.mark : chart.mark.type) === 'range';

  return (
    <Section title={axis === 'x' ? 'Horizontal axis' : 'Vertical axis'}>
      <Field label="Field">
        <Select
          label={`${name} axis`}
          options={options}
          value={channel.field}
          onChange={(field) => setChannel(fieldChannel(chart, field, channel))}
        />
      </Field>
      <Field label="Title">
        <DraftTextField
          label={`${name} axis title`}
          value={config.title ?? ''}
          onCommit={(title) => setChannel({ ...channel, axis: { ...config, title } })}
        />
      </Field>
      <Checkbox
        label="Show axis"
        value={channel.axis !== false && channel.axis !== null}
        onChange={(shown) => setChannel({ ...channel, axis: shown ? {} : false })}
      />
      {channel.type === 'quantitative' && (
        <>
          <Field label="Format">
            <NumberFormatSelect
              label={`${name} value format`}
              value={channel.format}
              onChange={(format) => setChannel({ ...channel, format, axis: { ...config, format } })}
            />
          </Field>
          <Field label="Baseline">
            <Select
              label="Zero baseline"
              options={ZERO_BASELINE_OPTIONS}
              value={zeroBaselineValue(channel)}
              onChange={(choice) => setChannel(withZeroBaseline(channel, choice))}
            />
          </Field>
        </>
      )}
      {isRange && (
        <Field label="Endpoint">
          <Select
            label="Interval endpoint"
            options={options}
            value={chart.encoding.x2?.field ?? null}
            onChange={(field) =>
              onEncoding({ ...chart.encoding, x2: { field, type: 'quantitative' } })
            }
          />
        </Field>
      )}
    </Section>
  );
}
