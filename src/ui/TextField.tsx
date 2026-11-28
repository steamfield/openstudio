/**
 * TextField: React Aria's TextField, one line with a `line-control` edge. Inside
 * a {@link Field} it takes the Field's help and error.
 */

/** Props for {@link TextField}. */
export interface TextFieldProps {
  /** The accessible name, such as "Headline" or "Text after the number". */
  label: string;
  /** The current text. */
  value: string;
  /** Called with the text on every keystroke. */
  onChange: (value: string) => void;
  /**
   * Called when the field loses focus. The editor commits text here, so one
   * edit is one undo step however many keys it took.
   */
  onBlur?: () => void;
  /** Muted text shown while the field is empty. */
  placeholder?: string;
  /** Sets the text in `type-data`, for format strings and identifiers. */
  isMono?: boolean;
  /** `full` (default) fills the row; `short` is sized for a prefix or suffix such as "%". */
  width?: 'full' | 'short';
  /** Disables the field. */
  isDisabled?: boolean;
}

/** A single-line text input. */
export function TextField(_props: TextFieldProps) {
  return <span data-stub="TextField" />;
}
