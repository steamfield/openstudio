/** Renders the controls for one chart axis. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { markOf } from '../../../core/chart-type';
import { encodingFields, encodingRows } from '../../../core/composition';
import { zeroBaselineValue } from '../../../core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, Section, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { fieldOptions } from '../../field-options';
import { ZERO_BASELINE_OPTIONS } from './chart-options';
import { NumberFormatSelect } from './NumberFormatSelect';

/** Props for {@link AxisSection}. */
export interface AxisSectionProps {
  /** The chart whose axis this is. */
  chart: ChartSpec;
  /** Which channel: x is "Horizontal axis", y is "Vertical axis". */
  axis: 'x' | 'y';
}

/** The section for one axis. */
export function AxisSection({ chart, axis }: AxisSectionProps): JSX.Element | null {
  const { apply } = useEditor();
  const channel = chart.encoding[axis];
  if (!channel) return null;
  const name = axis.toUpperCase();
  const config = typeof channel.axis === 'object' && channel.axis ? channel.axis : {};
  const fields = encodingFields(chart);
  const options = fieldOptions(encodingRows(chart), chart.fields, fields);
  const isRange = axis === 'x' && markOf(chart) === 'range';

  return (
    <Section title={axis === 'x' ? 'Horizontal axis' : 'Vertical axis'}>
      <Field label="Field">
        <Select
          label={`${name} axis`}
          options={options}
          value={channel.field}
          onChange={(field) => apply({ name: 'axis.setField', input: { axis, field } })}
        />
      </Field>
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
      {channel.type === 'quantitative' && (
        <>
          <Field label="Format">
            <NumberFormatSelect
              label={`${name} value format`}
              value={channel.format}
              onChange={(format) =>
                apply({ name: 'axis.setFormat', input: { axis, format: format ?? '' } })
              }
            />
          </Field>
          <Field label="Baseline">
            <Select
              label="Zero baseline"
              options={ZERO_BASELINE_OPTIONS}
              value={zeroBaselineValue(channel)}
              onChange={(choice) =>
                apply({ name: 'axis.setZeroBaseline', input: { axis, choice } })
              }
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
              apply({ name: 'axis.setIntervalEndpoint', input: { axis, field } })
            }
          />
        </Field>
      )}
    </Section>
  );
}
