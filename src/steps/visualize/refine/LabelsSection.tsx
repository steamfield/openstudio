/** Shows endpoint labels for lines and areas, and data labels for other marks. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { markOf } from '../../../core/chart-type';
import type { OperationName } from '../../../core/operations/types';
import { dataLabelsValue, endpointLabelsValue } from '../../../core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Select } from '../../../ui';
import { DATA_LABEL_OPTIONS, ENDPOINT_LABEL_OPTIONS } from './chart-options';

/** Props for {@link LabelsSection}. */
export interface LabelsSectionProps {
  /** The chart whose labels these are. */
  chart: ChartSpec;
  /** Operations declared for this section. */
  operations?: readonly OperationName[];
}

/** The labels section. */
export function LabelsSection({ chart }: LabelsSectionProps): JSX.Element {
  const { apply } = useEditor();
  const mark = markOf(chart);
  return (
    <Section title="Labels">
      {mark === 'line' || mark === 'area' ? (
        <Field label="Endpoints">
          <Select
            label="Endpoint labels"
            options={ENDPOINT_LABEL_OPTIONS}
            value={endpointLabelsValue(chart)}
            onChange={(choice) => apply({ name: 'labels.setEndpointLabels', input: { choice } })}
          />
        </Field>
      ) : (
        <Field label="Values">
          <Select
            label="Data labels"
            options={DATA_LABEL_OPTIONS}
            value={dataLabelsValue(chart)}
            onChange={(choice) => apply({ name: 'labels.setDataLabels', input: { choice } })}
          />
        </Field>
      )}
    </Section>
  );
}
