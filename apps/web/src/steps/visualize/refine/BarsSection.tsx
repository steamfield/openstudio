/** Stack choices and one-edit-per-gesture category spacing. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { sortNoun } from '@openstudio/core/operations/refine-chart-spec';
import type { OperationName } from '@openstudio/core/operations/types';
import { spacingOf, stackOf } from '@openstudio/core/refine/readers';
import { useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Segmented, Slider } from '../../../ui';
import { STACK_OPTIONS_BARS } from './chart-options';

/** Shows the declared bar settings. @throws Never. */
export function BarsSection({
  chart,
  operations,
}: {
  chart: ChartSpec;
  operations: readonly OperationName[];
}) {
  const { apply } = useEditor();
  const [draft, setDraft] = useState<number | null>(null);
  const noun = sortNoun(chart) === 'columns' ? 'Column' : 'Bar';
  const stacked = operations.includes('mark.setStack');
  const spacing = spacingOf(chart);
  const stackLabel = STACK_OPTIONS_BARS.find(({ value }) => value === stackOf(chart))?.label;
  return (
    <Section
      title="Bars"
      meta={stacked ? `${stackLabel}, spacing ${spacing}` : `Spacing ${spacing}`}
    >
      {stacked && (
        <Field label="Stack" layout="stack">
          <Segmented
            label="Stack mode"
            options={STACK_OPTIONS_BARS}
            value={stackOf(chart)}
            onChange={(choice) => apply({ name: 'mark.setStack', input: { choice } })}
          />
        </Field>
      )}
      <Field label="Spacing">
        <Slider
          label={`${noun} spacing`}
          unit="%"
          minValue={0}
          maxValue={90}
          value={draft ?? spacing}
          onChange={setDraft}
          onChangeEnd={(percent) => {
            setDraft(null);
            if (percent !== spacing) apply({ name: 'bars.setSpacing', input: { percent } });
          }}
        />
      </Field>
    </Section>
  );
}
