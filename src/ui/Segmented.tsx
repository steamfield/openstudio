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

/** A segmented control; the selected segment is filled with `ink`. */
export function Segmented<T extends string>(_props: SegmentedProps<T>) {
  return <span data-stub="Segmented" />;
}
