/**
 * TextField: React Aria's TextField, one line with a `line-control` edge. Inside
 * a {@link Field} it takes the Field's help and error.
 */

import type { Ref } from 'react';
import { TextField as AriaTextField, Input } from 'react-aria-components';
import { classes } from './classes';
import { useFieldContext } from './Field';

/** Props for {@link TextField}. */
export interface TextFieldProps {
  /** The input element, for focus after a screen action. */
  inputRef?: Ref<HTMLInputElement>;
  /** The accessible name, such as "Headline" or "Text after the number". */
  label: string;
  /** Masks provider keys while preserving the normal input states. */
  type?: 'text' | 'password';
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
  /** Maximum number of characters the browser accepts. */
  maxLength?: number;
  /** Disables the field. */
  isDisabled?: boolean;
  /** Focuses the field when it mounts, as the first field of a dialog. */
  autoFocus?: boolean;
}

/** A single-line text input. */
export function TextField({
  label,
  inputRef,
  type = 'text',
  value,
  onChange,
  onBlur,
  placeholder,
  isMono,
  width = 'full',
  isDisabled,
  maxLength,
  autoFocus,
}: TextFieldProps) {
  const field = useFieldContext();
  const description = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');

  return (
    <AriaTextField
      aria-label={label}
      aria-describedby={description || undefined}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      isDisabled={isDisabled}
      isInvalid={field?.isInvalid}
      autoFocus={autoFocus}
      className={width === 'short' ? 'w-16 max-w-full' : 'w-full min-w-0'}
    >
      <Input
        ref={inputRef}
        type={type}
        maxLength={maxLength}
        autoComplete={type === 'password' ? 'off' : undefined}
        placeholder={placeholder}
        className={classes(
          'block h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink placeholder:text-muted placeholder:opacity-100',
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
