import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { Field, Section, Select } from '../../../ui';
import { CATEGORY_ORDER_OPTIONS, categoryOrderValue, withCategoryOrder } from './chart-options';

/**
 * Section "Sorting": the category order of each nominal or ordinal axis. Its meta
 * is "Data order" when every order is the source order.
 */

/** Props for {@link SortingSection}. */
export interface SortingSectionProps {
  /** The chart whose categories these are. */
  chart: ChartSpec;
  /** Proposes the edited encoding; ChartRefine guards and commits it. */
  onEncoding(encoding: Encoding): void;
}

const AXES = ['x', 'y'] as const;

/** The sorting section. */
export function SortingSection({ chart, onEncoding }: SortingSectionProps): JSX.Element {
  const sortable = AXES.flatMap((axis) => {
    const channel = chart.encoding[axis];
    return channel && (channel.type === 'nominal' || channel.type === 'ordinal')
      ? [{ axis, channel, order: categoryOrderValue(channel) }]
      : [];
  });
  const isSourceOrder = sortable.every(({ order }) => order === 'source');

  return (
    <Section title="Sorting" meta={isSourceOrder ? 'Data order' : undefined}>
      {sortable.map(({ axis, channel, order }) => (
        <Field key={axis} label={axis === 'x' ? 'Horizontal' : 'Vertical'}>
          <Select
            label={`${axis.toUpperCase()} category order`}
            options={CATEGORY_ORDER_OPTIONS.filter(
              (option) => option.value !== 'custom' || order === 'custom',
            )}
            value={order}
            onChange={(choice) => {
              if (choice !== 'custom')
                onEncoding({ ...chart.encoding, [axis]: withCategoryOrder(channel, choice) });
            }}
          />
        </Field>
      ))}
    </Section>
  );
}
