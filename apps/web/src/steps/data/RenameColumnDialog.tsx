/**
 * The dialog the column menu's Rename opens: one heading field and a Rename button that applies
 * `data.renameColumn`. A refused name keeps the dialog open with the refusal under the field.
 */

import { type JSX, useEffect, useRef, useState } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Dialog, DialogPresence, Field, TextField } from '../../ui';

/** Props for {@link RenameColumnDialog}. */
export interface RenameColumnDialogProps {
  /** The column's current name in the source. */
  column: string;
  /** Whether the dialog is open. */
  isOpen: boolean;
  /** Called when the dialog closes, after a rename or a dismissal. */
  onClose(): void;
}

/** The open dialog's form, mounted fresh on each open so it starts from the current name. */
function RenameColumnForm({ column, onClose }: Omit<RenameColumnDialogProps, 'isOpen'>) {
  const { applyInDialog } = useEditor();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);
  const [name, setName] = useState(column);
  const [error, setError] = useState('');
  const rename = () => {
    const result = applyInDialog({ name: 'data.renameColumn', input: { column, name } });
    if (result.ok) onClose();
    else setError(result.message);
  };
  return (
    <Dialog
      title={`Rename ${column}`}
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      actions={
        <>
          <Button variant="ghost" onPress={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onPress={rename}>
            Rename
          </Button>
        </>
      }
    >
      <form
        noValidate
        onChange={() => setError('')}
        onSubmit={(event) => {
          event.preventDefault();
          rename();
        }}
      >
        <Field label="Column name" layout="stack" error={error}>
          <TextField
            autoFocus
            inputRef={input}
            label="Column name"
            value={name}
            onChange={setName}
          />
        </Field>
      </form>
    </Dialog>
  );
}

/**
 * The "Rename <column>" dialog, rendered only while open.
 * @throws Never: a refused name shows in the dialog.
 */
export function RenameColumnDialog({
  isOpen,
  ...props
}: RenameColumnDialogProps): JSX.Element | null {
  return <DialogPresence>{isOpen && <RenameColumnForm {...props} />}</DialogPresence>;
}
