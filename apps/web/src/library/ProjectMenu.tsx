/** A project page's More menu and its one-line note, edited in place. */
import type { LibraryProject } from '@openstudio/library/projects';
import { useEffect, useRef, useState } from 'react';
import { chartCount } from '../charts/bulk-actions';
import { personName } from '../charts/store-words';
import { Button, Field, Menu, TextField } from '../ui';

interface MenuProps {
  project: LibraryProject;
  /** Live charts in the project. */
  count: number;
  canManage: boolean;
  memberId?: string;
  onRename(): void;
  onEditNote(): void;
  onDownload(): void;
  onArchive(archived: boolean): void;
  onDelete(): void;
}

function makerName(project: LibraryProject, memberId?: string) {
  return !project.createdBy || project.createdBy.id === memberId
    ? 'you'
    : personName(project.createdBy);
}

/** Members who did not make a served project keep Download; the rest is disabled with the reason. */
export function ProjectMenu(props: MenuProps) {
  const { project, count, canManage } = props;
  const maker = makerName(project, props.memberId);
  const label = `More for ${project.name}`;
  return (
    <Menu
      label={label}
      trigger={<Button variant="ghost" icon="overflow" aria-label={label} />}
      header={
        canManage ? undefined : (
          <div className="grid max-w-72 gap-1">
            <p className="type-body-strong text-ink wrap-anywhere">{project.name}</p>
            <p className="type-caption text-muted">
              Made by {maker} · {chartCount(count)}
            </p>
            <p className="type-caption text-muted">
              Only {maker} or an admin can rename, archive or delete it. Anyone can move charts in
              or out.
            </p>
          </div>
        )
      }
      sections={[
        {
          id: 'project',
          items: [
            {
              id: 'rename',
              label: 'Rename project',
              onAction: props.onRename,
              isDisabled: !canManage,
            },
            {
              id: 'note',
              label: 'Edit note',
              onAction: props.onEditNote,
              isDisabled: !canManage,
            },
            {
              id: 'download',
              label: 'Download project charts',
              onAction: props.onDownload,
              isDisabled: !count,
            },
            {
              id: 'archive',
              label: project.archived ? 'Unarchive project' : 'Archive project',
              onAction: () => props.onArchive(!project.archived),
              isDisabled: !canManage,
            },
          ],
        },
        {
          id: 'danger',
          items: [
            {
              id: 'delete',
              label: 'Delete project',
              onAction: props.onDelete,
              isDanger: true,
              isDisabled: !canManage,
            },
          ],
        },
      ]}
    />
  );
}

interface NoteProps {
  project: LibraryProject;
  canManage: boolean;
  editing: boolean;
  pending: boolean;
  error: string;
  onEdit(): void;
  onSave(note: string): void;
  onCancel(): void;
}

/** Shows the note, or for a manager an Add a note button that turns into the field in place. */
export function ProjectNote(props: NoteProps) {
  const { project, canManage, editing } = props;
  const add = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(editing);
  useEffect(() => {
    // Closing the field puts focus back where the author started.
    if (wasEditing.current && !editing && document.activeElement === document.body)
      add.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  if (editing) return <NoteEditor key={project.id} {...props} />;
  if (project.note)
    return <p className="type-body max-w-200 text-ink-2 wrap-anywhere">{project.note}</p>;
  if (!canManage || project.archived) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <Button ref={add} variant="text" onPress={props.onEdit}>
        Add a note
      </Button>
      <span className="type-caption text-muted">
        such as when it runs or where the data came from
      </span>
    </div>
  );
}

function NoteEditor({ project, pending, error, onSave, onCancel }: NoteProps) {
  const [note, setNote] = useState(project.note);
  const save = () => {
    if (!pending) onSave(note.trim());
  };
  return (
    <form
      className="grid max-w-160 gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !pending) {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <Field label="Project note" hideLabel layout="stack" error={error}>
        <TextField
          label="Project note"
          value={note}
          maxLength={500}
          autoFocus
          placeholder="When it runs, where the data came from"
          onChange={setNote}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="secondary">
          Save note
        </Button>
        <Button variant="ghost" onPress={onCancel} isDisabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
