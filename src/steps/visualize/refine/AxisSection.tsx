/** Renders the controls for one chart axis. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import type { OperationName } from '../../../core/operations/types';
import { zeroBaselineValue } from '../../../core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, Section, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { ZERO_BASELINE_OPTIONS } from './chart-options';
import { NumberFormatSelect } from './NumberFormatSelect';

/** Props for {@link AxisSection}. @throws Never. */
export interface AxisSectionProps {
  /** The chart whose axis this is. */
  chart: ChartSpec;
  /** Operations declared for this section. */
  operations?: readonly OperationName[];
  /** Which channel: x is "Horizontal axis", y is "Vertical axis". */
  axis: 'x' | 'y';
}

/** The section for one axis. @throws Never. */
export function AxisSection({ chart, axis }: AxisSectionProps): JSX.Element | null {
  const { apply } = useEditor();
  const channel = chart.encoding[axis];
  if (!channel) return null;
  const name = axis.toUpperCase();
  const config = typeof channel.axis === 'object' && channel.axis ? channel.axis : {};

  return (
    <Section title={axis === 'x' ? 'Horizontal axis' : 'Vertical axis'}>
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
    </Section>
  );
}
