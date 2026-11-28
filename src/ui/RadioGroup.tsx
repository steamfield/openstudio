/**
 * RadioGroup: React Aria's RadioGroup, a stacked list of round radios filled
 * with `ink` when chosen. Each option's label row is its press target,
 * `h-control` tall. Arrow keys move the choice.
 */

import { useContext, useEffect } from 'react';
import { RadioGroup as AriaRadioGroup, Radio, RadioGroupStateContext } from 'react-aria-components';
import { classes } from './classes';
import { useFieldContext } from './Field';

/** One radio. */
export interface RadioOption<T extends string> {
  /** The value reported by `onChange`. */
  value: T;
  /** The radio's visible label and accessible name. */
  label: string;
  /** Shows the radio but stops it being chosen. */
  isDisabled?: boolean;
}

/** Props for {@link RadioGroup}. */
export interface RadioGroupProps<T extends string> {
  /** The group's accessible name, such as "Import action". */
  label: string;
  /** The radios, in order. */
  options: readonly RadioOption<T>[];
  /** The chosen value. */
  value: T;
  /** Called with the newly chosen value. */
  onChange: (value: T) => void;
  /** Disables every radio. */
  isDisabled?: boolean;
}

/** A group of radios. */
export function RadioGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  isDisabled,
}: RadioGroupProps<T>) {
  const field = useFieldContext();
  const description = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');
  const selected = options.find((option) => option.value === value);

  return (
    <AriaRadioGroup
      aria-label={label}
      aria-describedby={description || undefined}
      // A disabled radio cannot serve as React Aria's only tab stop.
      value={selected && (isDisabled || !selected.isDisabled) ? value : null}
      onChange={(next) => {
        const option = options.find((option) => option.value === next);
        if (option) onChange(option.value);
      }}
      isDisabled={isDisabled}
      isInvalid={field?.isInvalid}
      className="grid gap-1"
    >
      <RadioOptions options={options} />
    </AriaRadioGroup>
  );
}

function RadioOptions({ options }: { options: readonly RadioOption<string>[] }) {
  const state = useContext(RadioGroupStateContext);
  const lastFocused = state?.lastFocusedValue;
  const setLastFocused = state?.setLastFocusedValue;

  useEffect(() => {
    // React Aria may still remember an option that was disabled while it held focus.
    if (
      lastFocused != null &&
      !options.some(({ value, isDisabled }) => value === lastFocused && !isDisabled)
    ) {
      setLastFocused?.(null);
    }
  }, [options, lastFocused, setLastFocused]);

  return options.map((option) => <RadioOptionRow key={option.value} {...option} />);
}

function RadioOptionRow({ label, value, isDisabled }: RadioOption<string>) {
  return (
    <Radio
      value={value}
      isDisabled={isDisabled}
      className={classes(
        'group type-body inline-flex min-h-control w-fit max-w-full cursor-pointer items-center gap-2 text-ink data-hovered:bg-panel data-disabled:cursor-not-allowed data-disabled:text-muted',
        'transition-[background-color] duration-fast ease-out motion-reduce:transition-none',
      )}
    >
      <span
        aria-hidden="true"
        className={classes(
          'grid size-icon shrink-0 place-content-center rounded-full border border-line-control bg-canvas',
          'transition-[background-color,border-color] duration-fast ease-out motion-reduce:transition-none',
          'group-data-hovered:not-group-data-selected:not-group-data-invalid:border-line-strong',
          'group-data-selected:not-group-data-disabled:not-group-data-invalid:border-ink group-data-selected:not-group-data-disabled:bg-ink',
          'group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-2 group-data-focus-visible:outline-accent',
          'group-data-invalid:not-group-data-disabled:border-danger group-data-disabled:border-line group-data-disabled:bg-panel',
        )}
      >
        <span className="size-2 rounded-full group-data-selected:not-group-data-disabled:bg-canvas group-data-selected:group-data-disabled:bg-muted" />
      </span>
      <span className="truncate" title={label}>
        {label}
      </span>
    </Radio>
  );
}
