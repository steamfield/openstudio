/** The library's form for editing the public title a chart shows its readers. */

import { createContext, useContext, useEffect, useRef, useState } from 'react';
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

/** Edits a chart's public title from its library row; a blank title is allowed. */
export function RenameDialog(props: RenameDialogProps) {
  return props.isOpen ? <RenameForm key={props.title} {...props} /> : null;
}

function RenameForm({ title, onRename, onClose }: RenameDialogProps) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);
  const [name, setName] = useState(title);
  const { pending, error } = useContext(RenameDialogStatus);
  const submit = () => {
    if (!pending) onRename(name.trim());
  };

  return (
    <Dialog
      title="Edit chart title"
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen && !pending) onClose();
      }}
      actions={
        <>
          <Button variant="ghost" onPress={onClose} isDisabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onPress={submit} isDisabled={pending}>
            Save title
          </Button>
        </>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label="Readers see this title" layout="stack" error={error}>
          <TextField
            label="Readers see this title"
            autoFocus
            inputRef={input}
            value={name}
            onChange={setName}
            isDisabled={pending}
          />
        </Field>
      </form>
    </Dialog>
  );
}
