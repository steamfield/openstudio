/** The name and note form behind New project and Rename project. */
import type { LibraryProject } from '@openstudio/library/projects';
import { useState } from 'react';
import { Button, Dialog, Field, TextField } from '../ui';

/** What the form saves: a trimmed name, and for a new project its note. */
export interface ProjectFormValues {
  name: string;
  note?: string;
}

interface Props {
  /** The project being renamed; absent for a new project. */
  project?: LibraryProject;
  /** Every project, archived ones included, for the live duplicate check. */
  projects: readonly LibraryProject[];
  initialName?: string;
  /** How many selected charts move into the new project once it exists. */
  moving?: number;
  pending: boolean;
  /** The last save's refusal, in words. */
  error: string;
  onSubmit(values: ProjectFormValues): void;
  /** Called on each keystroke in the name, so a stale refusal goes away. */
  onEdit(): void;
  onClose(): void;
}

/** The store's own duplicate sentence, shown while typing so the author never meets it on save. */
export function duplicateNameError(
  projects: readonly LibraryProject[],
  name: string,
  id?: string,
): string {
  const wanted = name.trim().toLowerCase();
  const twin = projects.find((p) => p.id !== id && p.name.toLowerCase() === wanted);
  return wanted && twin ? `A project named ${twin.name} already exists.` : '';
}

/** Creates or renames a project. The primary button stays disabled while the name can't be saved. */
export function ProjectForm(props: Props) {
  const { project, projects, moving, pending, error, onSubmit, onEdit, onClose } = props;
  const [name, setName] = useState(props.initialName ?? project?.name ?? '');
  const [note, setNote] = useState('');
  const duplicate = duplicateNameError(projects, name, project?.id);
  const unchanged = project !== undefined && name.trim() === project.name;
  const blocked = !name.trim() || Boolean(duplicate) || unchanged;
  const title = project ? 'Rename project' : 'New project';
  const submit = () => {
    if (!blocked && !pending)
      onSubmit(project ? { name: name.trim() } : { name: name.trim(), note });
  };
  return (
    <Dialog
      title={title}
      isOpen
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      actions={
        <>
          <Button onPress={onClose} isDisabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onPress={submit} isDisabled={blocked}>
            {project ? 'Rename project' : 'Create project'}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label="Name" layout="stack" error={duplicate || error}>
          <TextField
            label="Name"
            value={name}
            maxLength={120}
            autoFocus
            onChange={(value) => {
              setName(value);
              onEdit();
            }}
          />
        </Field>
        {!project && (
          <Field label="Note (optional)" layout="stack">
            <TextField
              label="Note"
              value={note}
              maxLength={500}
              placeholder="When it runs, where the data came from"
              onChange={setNote}
            />
          </Field>
        )}
        {Boolean(moving) && (
          <p className="type-body text-ink-2">
            {moving === 1
              ? 'The selected chart moves into it.'
              : `The ${moving} selected charts move into it.`}
          </p>
        )}
        {/* Two fields need a submit button for Enter to submit; the dialog's foot holds the visible one. */}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
