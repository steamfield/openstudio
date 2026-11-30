/** Shows the panel and area comparison settings for the chart mark. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { markOf } from '../../../core/chart-type';
import type { OperationName } from '../../../core/operations/types';
import { areaComparisonValue } from '../../../core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Select } from '../../../ui';
import { AREA_COMPARISON_OPTIONS, markSectionTitle } from './chart-options';

/** Props for {@link MarkSection}. @throws Never. */
export interface MarkSectionProps {
  /** The chart whose marks these are. */
  chart: ChartSpec;
  /** Operations declared for this section. */
  operations?: readonly OperationName[];
}

/** The mark section. @throws Never. */
export function MarkSection({ chart }: MarkSectionProps): JSX.Element {
  const { apply } = useEditor();
  const mark = markOf(chart);
  return (
    <Section title={markSectionTitle(chart)}>
      {mark === 'area' && chart.encoding.y && (
        <Field label="Comparison">
          <Select
            label="Area comparison"
            options={AREA_COMPARISON_OPTIONS}
            value={areaComparisonValue(chart)}
            onChange={(choice) => apply({ name: 'mark.setAreaComparison', input: { choice } })}
          />
        </Field>
      )}
    </Section>
  );
}
