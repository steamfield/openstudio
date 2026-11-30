/** Empty-selectable note tools for the chart canvas. */

/** Choices with at most one armed tool and an explicit empty state. @throws Never. */
export interface ToolButtonsProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string; isDisabled?: boolean }[];
  value: T | null;
  onChange(value: T | null): void;
}

/** Renders the placement tool choices. @throws Never. */
export function ToolButtons<T extends string>(_props: ToolButtonsProps<T>) {
  return null;
}
