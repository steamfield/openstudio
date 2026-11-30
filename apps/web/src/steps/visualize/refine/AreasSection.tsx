/** Area stacking, with guidance when no series column is selected. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { seriesField } from '@openstudio/core/chart-types/shape';
import type { OperationName } from '@openstudio/core/operations/types';
import { stackOf } from '@openstudio/core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Segmented } from '../../../ui';
import { STACK_OPTIONS_AREAS } from './chart-options';

/** Shows the area's stack choice. @throws Never. */
export function AreasSection({
  chart,
}: {
  chart: ChartSpec;
  operations: readonly OperationName[];
}) {
  const { apply } = useEditor();
  const choice = stackOf(chart);
  const hasSeries = Boolean(seriesField(chart));
  return (
    <Section title="Areas" meta={STACK_OPTIONS_AREAS.find(({ value }) => value === choice)?.label}>
      <Field
        label="Stack"
        layout="stack"
        help={!hasSeries ? 'Choose a Group by column in Chart type first.' : undefined}
      >
        <Segmented
          label="Stack mode"
          options={STACK_OPTIONS_AREAS}
          value={choice}
          isDisabled={!hasSeries}
          onChange={(choice) => apply({ name: 'mark.setStack', input: { choice } })}
        />
      </Field>
    </Section>
  );
}
