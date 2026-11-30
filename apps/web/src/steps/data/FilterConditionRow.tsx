/**
 * One condition of the "Filter rows" dialog: a group "Condition N" with the column, the
 * comparison, and the value it takes, typed in the column's format.
 */

import type { FilterOp } from '@openstudio/core/recipe/types';
import type { JSX } from 'react';
import { Button, Field, Select, type SelectOption, TextArea, TextField } from '../../ui';

/** A condition as the dialog holds it while the author edits, values as typed. */
export interface ConditionDraft {
  /** Stable across edits and removals, so each row keeps its own fields. */
  key: number;
  /** The chosen column, or null before one is chosen. */
  column: string | null;
  op: FilterOp;
  /** The one value of a single-value comparison. */
  value: string;
  /** The values of "is one of", one per line. */
  values: string;
}

/** Each comparison as the "Comparison" select names it, in the order it lists them. */
const COMPARISON_OPTIONS: readonly SelectOption<FilterOp>[] = [
  { value: 'equals', label: 'is' },
  { value: 'notEquals', label: 'is not' },
  { value: 'gt', label: 'is greater than' },
  { value: 'gte', label: 'is at least' },
  { value: 'lt', label: 'is less than' },
  { value: 'lte', label: 'is at most' },
  { value: 'oneOf', label: 'is one of' },
  { value: 'isEmpty', label: 'is empty' },
  { value: 'isNotEmpty', label: 'is not empty' },
];

/** Props for {@link FilterConditionRow}. */
export interface FilterConditionRowProps {
  /** The condition's place in the dialog, from 0; the group is named "Condition <index + 1>". */
  index: number;
  draft: ConditionDraft;
  /** The columns a condition can read at the filter's place in the recipe, with type icons. */
  columns: readonly SelectOption<string>[];
  onChange(draft: ConditionDraft): void;
  /** Removes this condition; absent while it is the only one. */
  onRemove?: () => void;
}

/** The value field the comparison takes: "Value", "Values" (one per line) or none. */
function ValueInput({ draft, onChange }: Pick<FilterConditionRowProps, 'draft' | 'onChange'>) {
  if (draft.op === 'isEmpty' || draft.op === 'isNotEmpty') return null;
  if (draft.op === 'oneOf')
    return (
      <Field label="Values" layout="stack" help="One value per line.">
        <TextArea
          label="Values"
          value={draft.values}
          onChange={(values) => onChange({ ...draft, values })}
        />
      </Field>
    );
  return (
    <Field label="Value">
      <TextField
        label="Value"
        value={draft.value}
        onChange={(value) => onChange({ ...draft, value })}
      />
    </Field>
  );
}

/**
 * The group "Condition N": "Column" and "Comparison" selects, the value field, and "Remove
 * condition" when there is more than one condition.
 * @throws Never.
 */
export function FilterConditionRow({
  index,
  draft,
  columns,
  onChange,
  onRemove,
}: FilterConditionRowProps): JSX.Element {
  return (
    <fieldset className="py-2">
      <legend className="type-label text-ink">Condition {index + 1}</legend>
      <div className="mt-2 grid gap-2">
        <Field label="Column">
          <Select
            label="Column"
            options={columns}
            value={draft.column}
            placeholder="Choose a column"
            onChange={(column) => onChange({ ...draft, column })}
          />
        </Field>
        <Field label="Comparison">
          <Select
            label="Comparison"
            options={COMPARISON_OPTIONS}
            value={draft.op}
            onChange={(op) => onChange({ ...draft, op })}
          />
        </Field>
        <ValueInput draft={draft} onChange={onChange} />
        {onRemove && (
          <div className="flex justify-end">
            <Button variant="ghost" onPress={onRemove}>
              Remove condition
            </Button>
          </div>
        )}
      </div>
    </fieldset>
  );
}
