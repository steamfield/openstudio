import { createContext, type ReactNode, useContext, useId, useMemo } from 'react';
import { classes } from './classes';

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
  /** Omits visible label text; the control still supplies its accessible name. */
  hideLabel?: boolean;
  /**
   * Label beside the control (`row`, the default), above it (`stack`), or as a
   * narrow index beside it with notes across the full width below (`index`, for
   * numbered list rows such as palette swatches).
   */
  layout?: 'row' | 'stack' | 'index';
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

const ROW_CLASSES =
  'grid min-h-control grid-cols-[--spacing(24)_minmax(0,1fr)] items-center gap-x-2 gap-y-1';
const STACK_CLASSES = 'grid grid-cols-[minmax(0,1fr)] gap-y-1';
const INDEX_CLASSES =
  'grid min-h-control grid-cols-[--spacing(4)_minmax(0,1fr)] items-center gap-x-2';
const LAYOUT_CLASSES = { row: ROW_CLASSES, stack: STACK_CLASSES, index: INDEX_CLASSES };
/** In a row layout the help and error sit under the control, not under the label. */
const ROW_NOTE_CLASSES = 'col-start-2';
/** In an index layout the notes span both columns, under the index and the control. */
const INDEX_NOTE_CLASSES = 'col-span-2 pb-1';
const NOTE_CLASSES = { row: ROW_NOTE_CLASSES, stack: undefined, index: INDEX_NOTE_CLASSES };

/** A labelled inspector row that provides {@link FieldContextValue} to its controls. */
export function Field({
  label,
  hideLabel = false,
  layout = 'row',
  help,
  error,
  children,
}: FieldProps) {
  const descriptionId = useId();
  const errorId = useId();
  const hasHelp = help !== undefined && help !== null && help !== false;
  const hasError = Boolean(error);
  const context = useMemo<FieldContextValue>(
    () => ({
      descriptionId: hasHelp ? descriptionId : undefined,
      errorId: hasError ? errorId : undefined,
      isInvalid: hasError,
    }),
    [hasHelp, hasError, descriptionId, errorId],
  );
  const shown = hideLabel ? 'stack' : layout;
  const noteClasses = NOTE_CLASSES[shown];

  return (
    <FieldContext.Provider value={context}>
      <div className={LAYOUT_CLASSES[shown]}>
        {!hideLabel && <span className="type-label text-ink-2">{label}</span>}
        <div className="flex min-w-0 items-center gap-2">{children}</div>
        {hasHelp && (
          <p id={descriptionId} className={classes('type-caption text-muted', noteClasses)}>
            {help}
          </p>
        )}
        {hasError && (
          <p id={errorId} role="alert" className={classes('type-caption text-danger', noteClasses)}>
            {error}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}
