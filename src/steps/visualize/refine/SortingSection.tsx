/** Shows the category order of each nominal or ordinal axis. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import type { OperationName } from '../../../core/operations/types';
import { categoryOrderValue } from '../../../core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Select } from '../../../ui';
import { CATEGORY_ORDER_OPTIONS } from './chart-options';

/** Props for {@link SortingSection}. */
export interface SortingSectionProps {
  /** The chart whose categories these are. */
  chart: ChartSpec;
  /** Operations declared for this section. */
  operations?: readonly OperationName[];
}

const AXES = ['x', 'y'] as const;

/** The sorting section. */
export function SortingSection({ chart }: SortingSectionProps): JSX.Element {
  const { apply } = useEditor();
  const sortable = AXES.flatMap((axis) => {
    const channel = chart.encoding[axis];
    return channel && (channel.type === 'nominal' || channel.type === 'ordinal')
      ? [{ axis, order: categoryOrderValue(channel) }]
      : [];
  });
  const isSourceOrder = sortable.every(({ order }) => order === 'source');

  return (
    <Section title="Sorting" meta={isSourceOrder ? 'Data order' : undefined}>
      {sortable.map(({ axis, order }) => (
        <Field key={axis} label={axis === 'x' ? 'Horizontal' : 'Vertical'}>
          <Select
            label={`${axis.toUpperCase()} category order`}
            options={CATEGORY_ORDER_OPTIONS.filter(
              (option) => option.value !== 'custom' || order === 'custom',
            )}
            value={order}
            onChange={(choice) => {
              if (choice !== 'custom')
                apply({ name: 'sorting.setCategoryOrder', input: { axis, choice } });
            }}
          />
        </Field>
      ))}
    </Section>
  );
}
