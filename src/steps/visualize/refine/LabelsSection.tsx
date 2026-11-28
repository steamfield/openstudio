import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { Field, Section, Select } from '../../../ui';
import {
  DATA_LABEL_OPTIONS,
  dataLabelsValue,
  ENDPOINT_LABEL_OPTIONS,
  endpointLabelsValue,
  withDataLabels,
  withEndpointLabels,
} from './chart-options';

/**
 * Section "Labels": "Endpoint labels" for line and area charts, "Data labels" for
 * every other mark.
 */

/** Props for {@link LabelsSection}. */
export interface LabelsSectionProps {
  /** The chart whose labels these are. */
  chart: ChartSpec;
  /** Commits the edited chart. */
  onChange(spec: ChartSpec): void;
}

/** The labels section. */
export function LabelsSection({ chart, onChange }: LabelsSectionProps): JSX.Element {
  const mark = typeof chart.mark === 'string' ? chart.mark : chart.mark.type;
  return (
    <Section title="Labels">
      {mark === 'line' || mark === 'area' ? (
        <Field label="Endpoints">
          <Select
            label="Endpoint labels"
            options={ENDPOINT_LABEL_OPTIONS}
            value={endpointLabelsValue(chart)}
            onChange={(choice) => onChange(withEndpointLabels(chart, choice))}
          />
        </Field>
      ) : (
        <Field label="Values">
          <Select
            label="Data labels"
            options={DATA_LABEL_OPTIONS}
            value={dataLabelsValue(chart)}
            onChange={(choice) => onChange(withDataLabels(chart, choice))}
          />
        </Field>
      )}
    </Section>
  );
}
