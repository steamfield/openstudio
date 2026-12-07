/** Imitates apps/web/src/steps/DraftTextField.tsx. */
/**
 * A demo's text field that commits the way the editor's does: typing changes
 * only the draft, and Enter or leaving the field commits it as one Undo step.
 * The island owns the draft, so the demo pointer can type into it too.
 */
import { useId } from 'react';

export type DraftFieldProps = {
  /** The field's id in the island's state; the pointer's typing names it. */
  field: string;
  label: string;
  /** Visible row label when the accessible input name is more specific. */
  displayLabel?: string;
  /** The committed value. */
  value: string;
  /** The text being typed, or null when the field shows its committed value. */
  draft: string | null;
  disabled: boolean;
  /** A refusal from the operation, shown under the field as the operation wrote it. */
  error?: string | null;
  onDraft: (text: string) => void;
  onCommit: (text: string) => void;
};

/** The labelled input. */
export function DraftField({
  field,
  label,
  displayLabel,
  value,
  draft,
  disabled,
  error,
  onDraft,
  onCommit,
}: DraftFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="demo-field">
      <label className="demo-label" htmlFor={id}>
        {displayLabel ?? label}
      </label>
      <input
        id={id}
        className="demo-input"
        aria-label={displayLabel ? label : undefined}
        data-field={field}
        value={draft ?? value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onCommit(event.currentTarget.value);
        }}
        onBlur={(event) => {
          if (draft !== null) onCommit(event.currentTarget.value);
        }}
      />
      {error ? (
        <p id={errorId} className="demo-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
