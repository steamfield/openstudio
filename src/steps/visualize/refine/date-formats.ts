import { isDateFormat } from '../../../core/operations/refine-table';
import type { SelectOption } from '../../../ui';
import { AUTOMATIC } from './number-formats';

/**
 * The date format presets the Refine controls offer for a date column, in their menu order.
 * Each label is how 15 March 2024 reads in that format. "Automatic" is no format, written as
 * {@link AUTOMATIC} as for number formats. Pure.
 */

/** The date presets, led by Automatic. */
export const DATE_FORMAT_PRESETS: readonly SelectOption<string>[] = [
  { value: AUTOMATIC, label: 'Automatic' },
  { value: '%Y-%m-%d', label: '2024-03-15' },
  { value: '%b %-d, %Y', label: 'Mar 15, 2024' },
  { value: '%b %Y', label: 'Mar 2024' },
  { value: '%Y', label: '2024' },
];

/**
 * The date presets, led by "Custom · <format>" when `current` is a format no preset has, so an
 * authored format stays visible and selectable.
 */
export function dateFormatOptions(current?: string): SelectOption<string>[] {
  const isCustom =
    !!current &&
    isDateFormat(current) &&
    !DATE_FORMAT_PRESETS.some((preset) => preset.value === current);
  return isCustom
    ? [{ value: current, label: `Custom · ${current}` }, ...DATE_FORMAT_PRESETS]
    : [...DATE_FORMAT_PRESETS];
}

/**
 * The option value for `current`: the format when it is a date format, else {@link AUTOMATIC},
 * because the engine ignores a leftover number format on a date column.
 */
export function dateFormatValue(current?: string): string {
  return current && isDateFormat(current) ? current : AUTOMATIC;
}
/** Axis date label choices with a format notation beside each example. @throws Never. */
export const AXIS_DATE_FORMATS: readonly { value: string; label: string; meta: string }[] = [
  { value: '%Y', label: '2024', meta: 'YYYY' },
  { value: '’%y', label: '’24', meta: '’YY' },
  { value: '%b %Y', label: 'Jan 2024', meta: 'MMM YYYY' },
  { value: '%B %Y', label: 'January 2024', meta: 'MMMM YYYY' },
  { value: '%Y-%m', label: '2024-01', meta: 'YYYY-MM' },
];
