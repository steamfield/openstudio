import { createContext, type ReactNode, useContext } from 'react';

/**
 * Field: an inspector row with a visible label, the control, and help or an
 * error under the control. `row` puts the label in a 96px column on the left;
 * `stack` puts it above for long controls such as a textarea.
 *
 * The label is visible text only. Each control inside still takes its own
 * `label`, which is its accessible name, so pass the same words when the row
 * holds one control. Help and error reach the controls through
 * {@link useFieldContext}: every field primitive (TextField, TextArea,
 * NumberField, Select, Combobox, ColorField, Slider, RadioGroup, Segmented)
 * reads it and sets `aria-describedby` and `aria-invalid` from it.
 */

/** What a Field tells the controls inside it. */
export interface FieldContextValue {
  /** The id of the help text, when there is help. */
  descriptionId?: string;
  /** The id of the error message, when there is an error. */
  errorId?: string;
  /** True while the Field shows an error; the control shows its `danger` edge. */
  isInvalid: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/**
 * The enclosing Field's description, error and invalid state, or null outside a
 * Field. Controls join `descriptionId` and `errorId` into `aria-describedby`.
 */
export function useFieldContext(): FieldContextValue | null {
  return useContext(FieldContext);
}

/** Props for {@link Field}. */
export interface FieldProps {
  /** The visible label, such as "Range" or "Before the number". */
  label: string;
  /** Label beside the control (`row`, the default) or above it (`stack`). */
  layout?: 'row' | 'stack';
  /** Help under the control in `type-caption`; may hold a text Button. */
  help?: ReactNode;
  /**
   * An error in words. It shows under the control, is announced
   * (`role="alert"`), and makes the controls inside invalid.
   */
  error?: string;
  /** One control, or a few for a compound row such as a range's two numbers. */
  children: ReactNode;
}

/** A labelled inspector row that provides {@link FieldContextValue} to its controls. */
export function Field(_props: FieldProps) {
  return <span data-stub="Field" />;
}
