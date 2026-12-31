/**
 * The table bar's "Stack columns into series" control: a button that opens the dialog "Stack
 * columns into series", which edits the recipe's Data-owned stack (prefilled with its columns and
 * names) or adds one, through `recipe.stack`.
 *
 * The dialog, as `stackColumns` in `src/test/recipe-controls.ts` drives it: a group "Columns to
 * stack" with one checkbox per source column, labelled with the column; text fields "Name column" (the
 * key, such as "company") and "Value column" (such as "revenue"); and the buttons "Stack columns"
 * and "Cancel". A refusal stays on the dialog's error line.
 */

import { lockedIdentityField, type StudioProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { type JSX, useState } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Checkbox, Dialog, DialogPresence, Field, Notice, TextField } from '../../ui';
import { gridColumns } from './grid';

const TITLE = 'Stack columns into series';

/** The source columns an author can stack: every grid column except the row identity. */
function stackableColumns(project: StudioProject): string[] {
  const identity = lockedIdentityField(project);
  return gridColumns(project.source, project.sourceFields).filter((column) => column !== identity);
}

type DataStack = Extract<RecipeStep, { kind: 'stack' }>;

/** The first stack the Data step owns, which the dialog edits; Columns manages its own. */
function dataStack(recipe: readonly RecipeStep[]): DataStack | null {
  for (const step of recipe) if (step.kind === 'stack' && step.owner === 'data') return step;
  return null;
}

/** The open dialog's form, mounted fresh on each open so it starts from the current stack. */
function StackColumnsForm({ onClose, step }: { onClose(): void; step?: DataStack }): JSX.Element {
  const { state, applyInDialog } = useEditor();
  const project = state.history.present;
  const columns = stackableColumns(project);
  const current = step ?? dataStack(project.recipe);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set(current?.columns));
  const [key, setKey] = useState(current?.key ?? '');
  const [value, setValue] = useState(current?.value ?? '');
  const [error, setError] = useState('');

  const toggle = (column: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(column);
    else next.delete(column);
    setTicked(next);
  };
  const stack = () => {
    const input = {
      ...(current && { id: current.id }),
      columns: columns.filter((column) => ticked.has(column)),
      key,
      value,
    };
    const result = applyInDialog({ name: 'recipe.stack', input });
    if (result.ok) onClose();
    else setError(result.message);
  };

  return (
    <Dialog
      title={TITLE}
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      actions={
        <>
          <Button variant="ghost" onPress={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onPress={stack}>
            Stack columns
          </Button>
        </>
      }
    >
      <form
        noValidate
        onChange={() => setError('')}
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          stack();
        }}
      >
        <fieldset className="grid min-w-0 gap-1">
          <legend className="type-label text-ink-2">Columns to stack</legend>
          <div className="grid max-h-60 min-w-0 overflow-y-auto">
            {columns.map((column) => (
              <Checkbox
                key={column}
                label={column}
                value={ticked.has(column)}
                onChange={(on) => toggle(column, on)}
              />
            ))}
          </div>
        </fieldset>
        <Field label="Name column">
          <TextField label="Name column" value={key} onChange={setKey} />
        </Field>
        <Field label="Value column">
          <TextField label="Value column" value={value} onChange={setValue} />
        </Field>
        {error && <Notice tone="danger" title={error} />}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/**
 * The "Stack columns into series" button, and its dialog while open.
 * @throws Never: a refusal shows on the dialog's error line.
 */
export function StackColumns({ step }: { step?: DataStack }): JSX.Element {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onPress={() => setOpen(true)}>
        {step ? 'Edit stack' : TITLE}
      </Button>
      <DialogPresence>
        {isOpen && <StackColumnsForm step={step} onClose={() => setOpen(false)} />}
      </DialogPresence>
    </>
  );
}
