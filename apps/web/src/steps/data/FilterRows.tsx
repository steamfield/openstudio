/**
 * The table bar's "Filter rows" control: a button that opens the dialog "Filter rows", which edits
 * the recipe's Data filter (prefilled with its conditions) or adds one, through `recipe.setFilter`.
 *
 * The dialog, as `filterRows` in `src/test/data-step.ts` drives it: one group per condition named
 * "Condition 1" onward, each with a "Column" select, a "Comparison" select (options "is", "is
 * not", "is greater than", "is at least", "is less than", "is at most", "is one of", "is empty",
 * "is not empty"), a "Value" text field for the one-value comparisons or a "Values" text area (one
 * value per line) for "is one of", and a "Remove condition" button while there is more than one;
 * an "Add condition" button; a "Match" radio group ("All conditions", "Any condition") once there
 * are two or more; and the buttons "Apply filter" and "Cancel". A refusal stays on the dialog's
 * error line.
 */

import {
  filterValueText,
  MAX_CONDITIONS,
  type SetFilterInput,
} from '@openstudio/core/operations/recipe-filter';
import { lockedIdentityField, type StudioProject } from '@openstudio/core/project';
import { editableFilter, filterColumnsAt } from '@openstudio/core/recipe/data-steps';
import type { FilterRecipeStep } from '@openstudio/core/recipe/filter';
import { filterInsertIndex } from '@openstudio/core/recipe/order';
import type { FilterCondition } from '@openstudio/core/recipe/types';
import { type JSX, useMemo, useRef, useState } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Dialog, DialogPresence, Field, RadioGroup, type RadioOption } from '../../ui';
import { fieldOptions } from '../field-options';
import { type ConditionDraft, FilterConditionRow } from './FilterConditionRow';

type Match = 'all' | 'any';

const MATCH_OPTIONS: readonly RadioOption<Match>[] = [
  { value: 'all', label: 'All conditions' },
  { value: 'any', label: 'Any condition' },
];

/** A blank condition: no column yet, "is", no value. */
function blankDraft(key: number): ConditionDraft {
  return { key, column: null, op: 'equals', value: '', values: '' };
}

/** A stored condition as the dialog shows it, with its values in the column's format. */
function draftOf(project: StudioProject, condition: FilterCondition, key: number): ConditionDraft {
  const { column, op } = condition;
  const text = (value: string) => filterValueText(project, column, value);
  return {
    ...blankDraft(key),
    column,
    op,
    value: 'value' in condition ? text(condition.value) : '',
    values: condition.op === 'oneOf' ? condition.values.map(text).join('\n') : '',
  };
}

/**
 * The condition `draft` asks for, values as typed; "is one of" takes each nonblank line, trimmed.
 * Null while no column is chosen.
 */
function conditionOf({ column, op, value, values }: ConditionDraft): FilterCondition | null {
  if (column === null) return null;
  if (op === 'oneOf') {
    const lines = values.split('\n').map((line) => line.trim());
    return { column, op, values: lines.filter(Boolean) };
  }
  if (op === 'isEmpty' || op === 'isNotEmpty') return { column, op };
  return { column, op, value };
}

/**
 * The `recipe.setFilter` input the drafts ask for, or the sentence for the first condition with
 * no column chosen.
 */
function filterInput(
  drafts: readonly ConditionDraft[],
  match: Match,
  step: FilterRecipeStep | undefined,
): { input: SetFilterInput } | { error: string } {
  const conditions: FilterCondition[] = [];
  for (const [position, draft] of drafts.entries()) {
    const condition = conditionOf(draft);
    if (!condition) return { error: `Choose a column for condition ${position + 1}.` };
    conditions.push(condition);
  }
  return { input: { ...(step && { id: step.id }), match, conditions } };
}

/** The dialog's conditions, prefilled from `step`, with keyed edit, add and remove. */
function useConditionDrafts(project: StudioProject, step: FilterRecipeStep | undefined) {
  const nextKey = useRef(step?.conditions.length ?? 1);
  const [drafts, setDrafts] = useState<ConditionDraft[]>(() =>
    step
      ? step.conditions.map((condition, key) => draftOf(project, condition, key))
      : [blankDraft(0)],
  );
  return {
    drafts,
    change: (draft: ConditionDraft) =>
      setDrafts(drafts.map((current) => (current.key === draft.key ? draft : current))),
    remove: (key: number) => setDrafts(drafts.filter((draft) => draft.key !== key)),
    add: () => setDrafts([...drafts, blankDraft(nextKey.current++)]),
  };
}

/** The column choices for a filter at `index`, with type icons; rerun only when the data changes. */
function useColumnOptions(project: StudioProject, index: number) {
  const { source, sourceFields, recipe } = project;
  const identity = lockedIdentityField(project);
  return useMemo(
    () => fieldOptions(source, sourceFields, filterColumnsAt(source, recipe, index, identity)),
    [source, sourceFields, recipe, index, identity],
  );
}

/** The open dialog, mounted fresh on each open so it starts from the recipe as it is. */
function FilterRowsDialog({ onClose }: { onClose(): void }) {
  const { state, applyInDialog } = useEditor();
  const project = state.history.present;
  const step = editableFilter(project.recipe);
  const { drafts, change, remove, add } = useConditionDrafts(project, step);
  const [match, setMatch] = useState<Match>(step?.match ?? 'all');
  const [error, setError] = useState('');
  const index = step ? project.recipe.indexOf(step) : filterInsertIndex(project.recipe);
  const columns = useColumnOptions(project, index);

  const applyFilter = () => {
    const built = filterInput(drafts, match, step);
    if ('error' in built) {
      setError(built.error);
      return;
    }
    const result = applyInDialog({ name: 'recipe.setFilter', input: built.input });
    if (result.ok) onClose();
    else setError(result.message);
  };

  return (
    <Dialog
      title="Filter rows"
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      actions={
        <>
          <Button variant="ghost" onPress={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onPress={applyFilter}>
            Apply filter
          </Button>
        </>
      }
    >
      <form
        className="grid gap-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          applyFilter();
        }}
      >
        <div className="-mx-1 max-h-96 divide-y divide-line overflow-y-auto px-1">
          {drafts.map((draft, position) => (
            <FilterConditionRow
              key={draft.key}
              index={position}
              draft={draft}
              columns={columns}
              onChange={(next) => {
                setError('');
                change(next);
              }}
              onRemove={
                drafts.length > 1
                  ? () => {
                      setError('');
                      remove(draft.key);
                    }
                  : undefined
              }
            />
          ))}
        </div>
        <div>
          <Button onPress={add} isDisabled={drafts.length >= MAX_CONDITIONS}>
            Add condition
          </Button>
        </div>
        {drafts.length > 1 && (
          <Field label="Match">
            <RadioGroup label="Match" options={MATCH_OPTIONS} value={match} onChange={setMatch} />
          </Field>
        )}
        {error && (
          <p role="alert" className="type-caption text-danger">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/**
 * The "Filter rows" button and, while open, its dialog.
 * @throws Never: a refusal shows on the dialog's error line.
 */
export function FilterRows(): JSX.Element {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onPress={() => setOpen(true)}>
        Filter rows
      </Button>
      <DialogPresence>
        {isOpen && <FilterRowsDialog onClose={() => setOpen(false)} />}
      </DialogPresence>
    </>
  );
}
