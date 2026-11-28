/**
 * TextArea: React Aria's TextField with a TextArea, a multi-line input with a
 * `line-control` edge that the author can resize vertically. Inside a
 * {@link Field} it takes the Field's help and error.
 */

/** Props for {@link TextArea}. */
export interface TextAreaProps {
  /** The accessible name, such as "Notes" or "Or paste data". */
  label: string;
  /** The current text. */
  value: string;
  /** Called with the text on every keystroke. */
  onChange: (value: string) => void;
  /** Called when the field loses focus; the editor commits text here. */
  onBlur?: () => void;
  /** Muted text shown while the field is empty; may span lines. */
  placeholder?: string;
  /** Visible lines before it scrolls. Defaults to 3. */
  rows?: number;
  /** Sets the text in `type-data`, for pasted tables and JSON. */
  isMono?: boolean;
  /** Disables the field. */
  isDisabled?: boolean;
}

/** A multi-line text input. */
export function TextArea(_props: TextAreaProps) {
  return <span data-stub="TextArea" />;
}
