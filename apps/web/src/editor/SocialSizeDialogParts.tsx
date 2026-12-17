/** The fields, notes and foot buttons of the personal size dialog in `SocialSizeDialog.tsx`. */

import type { RefObject } from 'react';
import { Button, Field, TextField } from '../ui';

/** One side's pixel field, kept as typed text with a px unit after it. */
export function PixelField({
  label,
  inputRef,
  value,
  error,
  onChange,
}: {
  label: string;
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} error={error}>
      <TextField
        label={label}
        inputRef={inputRef}
        value={value}
        onChange={onChange}
        isMono
        width="short"
        maxLength={4}
      />
      <span className="type-body text-muted">px</span>
    </Field>
  );
}

/** What saving will do beyond the fields: a new size from a resize, and who sees the list. */
export function DraftNotes({
  mode,
  name,
  pixelsChanged,
  keepsId,
}: {
  mode: 'new' | 'edit' | 'copy';
  name: string;
  pixelsChanged: boolean;
  keepsId: boolean;
}) {
  return (
    <div className="type-caption grid gap-1 text-muted">
      {mode === 'edit' && pixelsChanged && (
        <p>Changing the pixels saves a new size. “{name}” stays as it is.</p>
      )}
      {mode === 'copy' && (
        <p>
          This chart keeps its own copy.{' '}
          {keepsId
            ? 'Saving adds it to your sizes for other charts.'
            : pixelsChanged
              ? 'Changing the pixels saves it as a new size.'
              : 'This browser already has a size with its ID, so the copy is saved as a new size.'}
        </p>
      )}
      <p>Check the headline and credits in Preview export. Short frames may leave out text.</p>
      <p>
        Sizes are kept in this browser for every chart, and anyone using this browser sees them.
      </p>
    </div>
  );
}

/** The form's foot: Delete size when editing, Cancel, and the save button. */
export function FormActions({
  canDelete,
  focusDelete,
  isStale,
  saveLabel,
  onDelete,
  onCancel,
  onSave,
}: {
  canDelete: boolean;
  focusDelete: boolean;
  isStale: boolean;
  saveLabel: string;
  onDelete: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <>
      {canDelete && (
        <span className="mr-auto">
          <Button autoFocus={focusDelete} variant="ghost" onPress={onDelete} isDisabled={isStale}>
            Delete size
          </Button>
        </span>
      )}
      <Button variant="ghost" onPress={onCancel}>
        Cancel
      </Button>
      <Button variant="primary" onPress={onSave} isDisabled={isStale}>
        {saveLabel}
      </Button>
    </>
  );
}

/** The foot while a delete waits for confirmation. */
export function DeleteActions({ onKeep, onDelete }: { onKeep: () => void; onDelete: () => void }) {
  return (
    <>
      <Button autoFocus onPress={onKeep}>
        Keep size
      </Button>
      <Button variant="primary" onPress={onDelete}>
        Delete size
      </Button>
    </>
  );
}
