/**
 * TextArea: React Aria's TextField with a TextArea, a multi-line input with a
 * `line-control` edge that the author can resize vertically. Inside a
 * {@link Field} it takes the Field's help and error.
 */

import type { ComponentProps } from 'react';
import { TextArea as AriaTextArea, TextField as AriaTextField } from 'react-aria-components';
import { classes } from './classes';
import { useFieldContext } from './Field';

/** Props for {@link TextArea}. */
export interface TextAreaProps {
  /** The accessible name, such as "Notes" or "Or paste data". */
  label: string;
  /** The current text. */
  value: string;
  /** Called with the text on every keystroke. */
  onChange: (value: string) => void;
  /** Called when the field receives focus. */
  onFocus?: () => void;
  /** Called when the field loses focus; the editor commits text here. */
  onBlur?: () => void;
  /** Handles keyboard commands without replacing the textarea. */
  onKeyDown?: ComponentProps<typeof AriaTextField>['onKeyDown'];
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
export function TextArea({
  label,
  value,
  onChange,
  onBlur,
  onFocus,
  onKeyDown,
  placeholder,
  rows = 3,
  isMono,
  isDisabled,
}: TextAreaProps) {
  const field = useFieldContext();
  const description = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');

  return (
    <AriaTextField
      aria-label={label}
      aria-describedby={description || undefined}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      isDisabled={isDisabled}
      isInvalid={field?.isInvalid}
      className="w-full min-w-0"
    >
      <AriaTextArea
        placeholder={placeholder}
        rows={rows}
        className={classes(
          'block min-h-16 w-full resize-y rounded-xs border border-line-control bg-canvas px-2 py-1 text-ink placeholder:text-muted placeholder:opacity-100',
          'transition-chrome',
          'data-hovered:not-data-invalid:border-line-strong data-invalid:not-data-disabled:border-2 data-invalid:not-data-disabled:border-danger',
          'data-focus-visible:focus-ring',
          'data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted',
          isMono ? 'type-data' : 'type-body',
        )}
      />
    </AriaTextField>
  );
}
