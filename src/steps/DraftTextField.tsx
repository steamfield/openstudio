import { type JSX, useState } from 'react';
import { TextArea, TextField } from '../ui';

/**
 * A text field that commits on blur, so one edit is one undo step. It keeps a
 * local draft while the author types and starts over whenever `value` changes.
 */

/** Props for {@link DraftTextField}. */
export interface DraftTextFieldProps {
  /** The accessible name, such as "Title" or "price, row 2". */
  label: string;
  /** The committed text. A new value replaces the draft. */
  value: string;
  /**
   * Called on blur with the draft, only when it differs from `value`. When it
   * throws, the draft keeps the typed text; the caller shows the error.
   */
  onCommit(value: string): void;
  /** Makes it a TextArea with this many rows; a single-line TextField otherwise. */
  rows?: number;
  /** Placeholder text. */
  placeholder?: string;
  /** Sets the text in `type-data`, for numbers and format strings. */
  isMono?: boolean;
  /** The single-line field's width: the row (`full`, default) or a short number. */
  width?: 'full' | 'short';
}

/** The field with its local draft; remounted by {@link DraftTextField} when `value` changes. */
function DraftInput({
  label,
  value,
  onCommit,
  rows,
  placeholder,
  isMono,
  width,
}: DraftTextFieldProps): JSX.Element {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  if (rows !== undefined)
    return (
      <TextArea
        label={label}
        value={draft}
        onChange={setDraft}
        onBlur={commit}
        rows={rows}
        placeholder={placeholder}
        isMono={isMono}
      />
    );
  return (
    <TextField
      label={label}
      value={draft}
      onChange={setDraft}
      onBlur={commit}
      placeholder={placeholder}
      isMono={isMono}
      width={width}
    />
  );
}

/** Text that commits on blur when it changed. */
export function DraftTextField(props: DraftTextFieldProps): JSX.Element {
  return <DraftInput key={props.value} {...props} />;
}
