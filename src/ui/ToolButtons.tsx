/** Empty-selectable note tools for the chart canvas. */
import { Group, ToggleButton } from 'react-aria-components';

/** Choices with at most one armed tool and an explicit empty state. @throws Never. */
export interface ToolButtonsProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string; isDisabled?: boolean }[];
  value: T | null;
  onChange(value: T | null): void;
}

/**
 * Renders optional tool choices as toggle buttons, with Tab moving between them.
 * ToggleButtonGroup's single-selection mode exposes radios, which cannot express these tools.
 * @throws Never.
 */
export function ToolButtons<T extends string>({
  label,
  options,
  value,
  onChange,
}: ToolButtonsProps<T>) {
  return (
    <Group
      aria-label={label}
      className="inline-flex min-h-control overflow-hidden rounded-xs border border-line-strong bg-canvas"
    >
      {options.map((option) => (
        <ToggleButton
          key={option.value}
          isSelected={value === option.value}
          onChange={(selected) => onChange(selected ? option.value : null)}
          isDisabled={option.isDisabled}
          className="type-label inline-flex flex-1 cursor-pointer items-center justify-center gap-2 border-l border-line-strong px-3 pointer-coarse:min-h-control text-ink-2 transition-chrome first:border-l-0 data-hovered:bg-panel data-hovered:text-ink data-selected:bg-ink data-selected:text-canvas data-disabled:cursor-not-allowed data-disabled:bg-panel data-disabled:text-muted data-focus-visible:focus-ring-inset"
        >
          {option.label}
        </ToggleButton>
      ))}
    </Group>
  );
}
