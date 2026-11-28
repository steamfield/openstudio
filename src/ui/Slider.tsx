/**
 * Slider: React Aria's Slider, a 2px rule with a square `ink` thumb, paired with
 * a {@link NumberField} on its right. Both edit the same value: arrow keys on the
 * thumb update the number, and a committed number moves the thumb.
 */

/** Props for {@link Slider}. */
export interface SliderProps {
  /**
   * The slider's accessible name, such as "Bar spacing". The paired number's
   * name is this label followed by " value", such as "Bar spacing value".
   */
  label: string;
  /** The current value. */
  value: number;
  /** Called as the value changes, from the thumb or the number. */
  onChange: (value: number) => void;
  /** The smallest value. */
  minValue: number;
  /** The largest value. */
  maxValue: number;
  /** The increment. Defaults to 1. */
  step?: number;
  /** A unit shown in the paired number, such as "%". */
  unit?: string;
  /** Disables both the slider and the number. */
  isDisabled?: boolean;
}

/** A slider with its paired number input. */
export function Slider(_props: SliderProps) {
  return <span data-stub="Slider" />;
}
