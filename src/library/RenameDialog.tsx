/** The library's title-editing form. */

import { createContext, useContext, useState } from 'react';
import { Button, Dialog, Field, TextField } from '../ui';

/** The editable title and actions of the rename dialog. */
export interface RenameDialogProps {
  title: string;
  isOpen: boolean;
  onRename(title: string): void;
  onClose(): void;
}

/** The screen's write status for the currently open rename dialog. */
export const RenameDialogStatus = createContext({ pending: false, error: '' });

/** Names a chart from its library row. */
export function RenameDialog(props: RenameDialogProps) {
  return props.isOpen ? <RenameForm key={props.title} {...props} /> : null;
}

function RenameForm({ title, onRename, onClose }: RenameDialogProps) {
  const [name, setName] = useState(title);
  const { pending, error } = useContext(RenameDialogStatus);
  const canRename = !pending && Boolean(name.trim());
  const submit = () => {
    if (canRename) onRename(name.trim());
  };

  return (
    <Dialog
      title="Rename chart"
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen && !pending) onClose();
      }}
      actions={
        <>
          <Button variant="ghost" onPress={onClose} isDisabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onPress={submit} isDisabled={!canRename}>
            Rename
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label="Name" layout="stack" error={error}>
          <TextField label="Name" value={name} onChange={setName} isDisabled={pending} />
        </Field>
      </form>
    </Dialog>
  );
}
