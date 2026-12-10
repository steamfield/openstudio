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
  const { applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [refused, setRefused] = useState<{
    project: typeof project;
    percent: number;
    message: string;
  } | null>(null);
  const [stackError, setStackError] = useState<{ project: typeof project; message: string } | null>(
    null,
  );
  if (refused && refused.project !== project) setRefused(null);
  if (stackError && stackError.project !== project) setStackError(null);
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
        <Field label="Stack" layout="stack" error={stackError?.message}>
          <Segmented
            label="Stack mode"
            options={STACK_OPTIONS_BARS}
            value={stackOf(chart)}
            onChange={(choice) => {
              const outcome = applyInDialog({ name: 'mark.setStack', input: { choice } });
              setStackError(outcome.ok ? null : { project, message: outcome.message });
            }}
          />
        </Field>
      )}
      <Field label="Spacing" error={refused?.message}>
        <Slider
          label={`${noun} spacing`}
          unit="%"
          minValue={0}
          maxValue={90}
          value={draft ?? refused?.percent ?? spacing}
          allowsOutOfRange
          onChange={setDraft}
          onChangeEnd={(percent) => {
            setDraft(null);
            if (percent !== spacing || refused) {
              const outcome = applyInDialog({ name: 'bars.setSpacing', input: { percent } });
              setRefused(outcome.ok ? null : { project, percent, message: outcome.message });
            }
          }}
        />
      </Field>
    </Section>
  );
}
