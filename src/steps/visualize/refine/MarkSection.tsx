/** Shows the panel and area comparison settings for the chart mark. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { markOf } from '../../../core/chart-type';
import { encodingFields, encodingRows } from '../../../core/composition';
import { areaComparisonValue } from '../../../core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Select } from '../../../ui';
import { fieldOptions, fromOption, toOption, withNone } from '../../field-options';
import { AREA_COMPARISON_OPTIONS, markSectionTitle } from './chart-options';

/** Props for {@link MarkSection}. */
export interface MarkSectionProps {
  /** The chart whose marks these are. */
  chart: ChartSpec;
}

/** The mark section. */
export function MarkSection({ chart }: MarkSectionProps): JSX.Element {
  const { apply } = useEditor();
  const mark = markOf(chart);
  const options = withNone(
    fieldOptions(encodingRows(chart), chart.fields, encodingFields(chart)),
    'Single panel',
  );
  return (
    <Section title={markSectionTitle(chart)}>
      <Field label="Panels">
        <Select
          label="Small multiples"
          options={options}
          value={toOption(chart.encoding.facet?.field)}
          onChange={(value) =>
            apply({ name: 'mark.setSmallMultiples', input: { field: fromOption(value) ?? '' } })
          }
        />
      </Field>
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
