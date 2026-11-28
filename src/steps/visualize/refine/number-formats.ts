import type { SelectOption } from '../../../ui';

/**
 * The number format presets the Refine controls offer, in the prototype's order
 * (ChartControls.tsx:109-117). "Automatic" is no format, written as
 * {@link AUTOMATIC} because option values cannot be empty. Pure.
 */

/** The option value that stands for no format. */
export const AUTOMATIC = '__auto__';

const PRESETS: readonly SelectOption<string>[] = [
  { value: AUTOMATIC, label: 'Automatic' },
  { value: ',.0f', label: 'Whole numbers' },
  { value: ',.2f', label: 'Two decimals' },
  { value: '.1%', label: 'Percent (fraction times 100)' },
  { value: '.1f', label: 'Percentage values (0–100)' },
  { value: '$,.0f', label: 'US dollars' },
  { value: '.3~s', label: 'Compact' },
];

/**
 * The presets, led by "Custom · <format>" when `current` is a format no preset
 * has, so an authored format stays visible and selectable.
 */
export function numberFormatOptions(current?: string): SelectOption<string>[] {
  const isCustom = !!current && !PRESETS.some((preset) => preset.value === current);
  return isCustom ? [{ value: current, label: `Custom · ${current}` }, ...PRESETS] : [...PRESETS];
}

/** The option value for a format: the format itself, or {@link AUTOMATIC} for none. */
export function formatOption(format?: string): string {
  return format ? format : AUTOMATIC;
}

/** The format an option value stands for, or undefined for {@link AUTOMATIC}. */
export function toFormat(value: string): string | undefined {
  return value === AUTOMATIC ? undefined : value;
}
