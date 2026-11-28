import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { encodingFields, encodingRows } from '../../../core/composition';
import { Field, Section, Select } from '../../../ui';
import { fieldOptions, fromOption, toOption, withNone } from '../../field-options';
import {
  AREA_COMPARISON_OPTIONS,
  areaComparisonValue,
  markSectionTitle,
  withAreaComparison,
} from './chart-options';

/**
 * The mark's section, titled by its mark ("Bars", "Lines", ...): "Small
 * multiples", and "Area comparison" for area charts.
 */

/** Props for {@link MarkSection}. */
export interface MarkSectionProps {
  /** The chart whose marks these are. */
  chart: ChartSpec;
  /** Commits an edit outside the encoding. No mark setting needs it yet. */
  onChange(spec: ChartSpec): void;
  /** Proposes an encoding change; ChartRefine guards and commits it. */
  onEncoding(encoding: Encoding): void;
}

/** The mark section. */
export function MarkSection({ chart, onEncoding }: MarkSectionProps): JSX.Element {
  const mark = typeof chart.mark === 'string' ? chart.mark : chart.mark.type;
  const options = withNone(
    fieldOptions(encodingRows(chart), chart.fields, encodingFields(chart)),
    'Single panel',
  );
  const chooseFacet = (value: string) => {
    const field = fromOption(value);
    const encoding = { ...chart.encoding };
    if (field) encoding.facet = { field, type: 'nominal' };
    else delete encoding.facet;
    onEncoding(encoding);
  };

  return (
    <Section title={markSectionTitle(chart)}>
      <Field label="Panels">
        <Select
          label="Small multiples"
          options={options}
          value={toOption(chart.encoding.facet?.field)}
          onChange={chooseFacet}
        />
      </Field>
      {mark === 'area' && chart.encoding.y && (
        <Field label="Comparison">
          <Select
            label="Area comparison"
            options={AREA_COMPARISON_OPTIONS}
            value={areaComparisonValue(chart)}
            onChange={(choice) => onEncoding(withAreaComparison(chart, choice))}
          />
        </Field>
      )}
    </Section>
  );
}
