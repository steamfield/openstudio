/** Shows the category domain order and applies sorting through chart operations. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { type SortOrder, sortNoun } from '../../../core/operations/refine-chart-spec';
import type { OperationName } from '../../../core/operations/types';
import { categoryOrderOf } from '../../../core/refine/category-order';
import { sortOf } from '../../../core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, ReorderList, Section, Segmented } from '../../../ui';

/** Props for {@link SortingSection}. @throws Never. */
export interface SortingSectionProps {
  /** The chart whose categories these are. */
  chart: ChartSpec;
  /** Operations declared for this section. */
  operations?: readonly OperationName[];
}

const ORDER_OPTIONS = [
  { value: 'data', label: 'Data' },
  { value: 'value', label: 'Value' },
  { value: 'name', label: 'Name' },
  { value: 'manual', label: 'By hand' },
] as const;
const FIXED_ORDER_HELP =
  'This axis lists its categories in a fixed order, so sorting cannot change it.';
type Mode = ReturnType<typeof sortOf>;

function sortSummary({ by, descending }: Mode): string {
  if (by === 'data') return 'Data order';
  if (by === 'manual') return 'By hand';
  if (by === 'name') return descending ? 'Name, Z to A' : 'Name, A to Z';
  return descending ? 'Value, descending' : 'Value, ascending';
}

function OrderField({
  noun,
  mode,
  fixed,
  error,
  onChange,
}: {
  noun: string;
  mode: Mode;
  fixed: boolean;
  error?: string;
  onChange: (by: Mode['by']) => void;
}) {
  return (
    <Field label="Order" layout="stack" help={fixed ? FIXED_ORDER_HELP : undefined} error={error}>
      <div className="w-full [&>div]:flex [&>div]:flex-wrap [&>div>label]:min-h-control [&>div>label]:grow [&>div>label]:justify-center">
        <Segmented
          label={`${noun} order`}
          options={ORDER_OPTIONS}
          value={mode.by}
          isDisabled={fixed}
          onChange={onChange}
        />
      </div>
    </Field>
  );
}

function CategoryOrderList({
  label,
  order,
  fixed,
  onChange,
}: {
  label: string;
  order: string[];
  fixed: boolean;
  onChange: (order: string[]) => void;
}) {
  return (
    <ReorderList
      label={label}
      items={order}
      getKey={(name) => name}
      getHandleLabel={(name) => `Move ${name}`}
      isDraggable={() => !fixed}
      onReorder={(from, to) => {
        const moved = [...order];
        moved.splice(to, 0, ...moved.splice(from, 1));
        onChange(moved);
      }}
    >
      {(name) => (
        <span className="min-w-0 flex-1 truncate" title={name}>
          {name}
        </span>
      )}
    </ReorderList>
  );
}

function ReverseOrder({
  mode,
  fixed,
  onChange,
}: {
  mode: Mode;
  fixed: boolean;
  onChange: (input: Omit<SortOrder, 'axis'>) => void;
}) {
  return (
    <>
      <p className="type-caption text-muted">
        Drag a handle to reorder. With the keyboard: Enter, then the arrow keys, then Enter.
      </p>
      {(mode.by === 'value' || mode.by === 'name') && (
        <Checkbox
          label="Reverse the order"
          isDisabled={fixed}
          value={mode.by === 'value' ? !mode.descending : mode.descending}
          onChange={() => onChange({ by: mode.by, descending: !mode.descending })}
        />
      )}
    </>
  );
}

function SortingControls({
  chart,
  error,
  onChange,
}: {
  chart: ChartSpec;
  error?: string;
  onChange: (input: SortOrder) => void;
}) {
  const categoryY = ['nominal', 'ordinal'].includes(chart.encoding.y?.type ?? '');
  const axis = categoryY ? 'y' : 'x';
  const noun = { bars: 'Bar', columns: 'Column', categories: 'Category' }[sortNoun(chart)];
  const mode = sortOf(chart, axis);
  const order = categoryOrderOf(chart, axis);
  const fixed = chart.encoding[axis]?.scale?.domain !== undefined;
  const change = (input: Omit<SortOrder, 'axis'>) => onChange({ axis, ...input });
  return (
    <Section title="Sorting" meta={sortSummary(mode)}>
      <OrderField
        noun={noun}
        mode={mode}
        fixed={fixed}
        error={error}
        onChange={(by) =>
          change({ by, descending: by === 'value', ...(by === 'manual' && { order }) })
        }
      />
      <CategoryOrderList
        label={`${noun} order, ${axis === 'y' ? 'top' : 'left'} first`}
        order={order}
        fixed={fixed}
        onChange={(order) => change({ by: 'manual', descending: false, order })}
      />
      <ReverseOrder mode={mode} fixed={fixed} onChange={change} />
    </Section>
  );
}

/** Shows sorting controls with operation refusals inline. @throws Never. */
export function SortingSection({ chart }: SortingSectionProps): JSX.Element {
  const { applyInDialog } = useEditor();
  const [error, setError] = useState<{ chart: ChartSpec; message: string } | null>(null);
  return (
    <SortingControls
      chart={chart}
      error={error?.chart === chart ? error.message : undefined}
      onChange={(input) => {
        const outcome = applyInDialog({ name: 'sorting.setOrder', input });
        setError(outcome.ok ? null : { chart, message: outcome.message });
      }}
    />
  );
}
