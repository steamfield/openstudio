import { Radio, RadioGroup } from 'react-aria-components';
import { useFieldContext } from './Field';

/**
 * Segmented: a single choice among a few short options in one `line-strong`
 * frame, as the preview width presets. Built as a React Aria RadioGroup, so arrow
 * keys move the selection and exactly one segment is selected.
 */

/** One segment. */
export interface SegmentedOption<T extends string> {
  /** The value reported by `onChange`. */
  value: T;
  /** The segment's visible text and accessible name. */
  label: string;
  /** Shows the segment but stops it being chosen. */
  isDisabled?: boolean;
}

/** Props for {@link Segmented}. */
export interface SegmentedProps<T extends string> {
  /** The group's accessible name, such as "Preview width". */
  label: string;
  /** The segments, in order. */
  options: readonly SegmentedOption<T>[];
  /** The selected segment's value. */
  value: T;
  /** Called with the newly selected value. */
  onChange: (value: T) => void;
  /** Disables every segment. */
  isDisabled?: boolean;
}

const FRAME_CLASSES =
  'inline-flex min-h-control overflow-hidden rounded-xs border border-line-strong bg-canvas';

const SEGMENT_CLASSES =
  // relative: React Aria's visually hidden radio is absolute and must stay inside its segment.
  'type-label relative inline-flex cursor-pointer items-center gap-2 border-l border-line-strong px-3 ' +
  // The frame's border sits outside the segments, so on touch each segment is the full 44px.
  'pointer-coarse:min-h-control ' +
  'text-ink-2 transition-chrome first:border-l-0 ' +
  'data-hovered:bg-panel data-hovered:text-ink ' +
  'data-selected:bg-ink data-selected:text-canvas ' +
  'data-disabled:cursor-not-allowed data-disabled:bg-panel data-disabled:text-muted ' +
  'data-focus-visible:focus-ring-inset';

/** A segmented control; the selected segment is filled with `ink`. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  isDisabled,
}: SegmentedProps<T>) {
  const field = useFieldContext();
  const describedBy = [field?.descriptionId, field?.errorId].filter(Boolean).join(' ');

  return (
    <RadioGroup
      aria-label={label}
      aria-describedby={describedBy || undefined}
      isInvalid={field?.isInvalid}
      orientation="horizontal"
      value={value}
      onChange={(next) => onChange(next as T)}
      isDisabled={isDisabled}
      className={FRAME_CLASSES}
    >
      {options.map((option) => (
        <Radio
          key={option.value}
          value={option.value}
          isDisabled={option.isDisabled}
          className={SEGMENT_CLASSES}
        >
          {option.label}
        </Radio>
      ))}
    </RadioGroup>
  );
}
