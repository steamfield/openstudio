/**
 * ColorField: a 20px swatch button and a mono hex input. The swatch opens a
 * color picker in a Popover (React Aria's ColorPicker, ColorArea and
 * ColorSlider). This is the only chrome that shows a chart color; the swatch's
 * fill is its one allowed `style` value.
 *
 * Names: the hex input is named `label` exactly, so a native color input it
 * replaces keeps its name; the swatch button is named "<label>, <value>", as
 * "Bar color, #8a8f98"; the picker is a dialog named `label`.
 */

/** Props for {@link ColorField}. */
export interface ColorFieldProps {
  /** The accessible name, such as "Color for Amazon". */
  label: string;
  /** The color as six lowercase hex digits, such as "#8a8f98". */
  value: string;
  /**
   * Called once per committed color, always as six lowercase hex digits:
   * when the hex input blurs or takes Enter (`#abc` and uppercase are accepted
   * and normalized; anything else reverts), and when the picker closes after a
   * change. Dragging in the picker does not call it on every move, so one
   * interaction is one undo step.
   */
  onChange: (value: string) => void;
  /** Disables the swatch and the input. */
  isDisabled?: boolean;
}

/** A color swatch with a hex input and a picker. */
export function ColorField(_props: ColorFieldProps) {
  return <span data-stub="ColorField" />;
}
