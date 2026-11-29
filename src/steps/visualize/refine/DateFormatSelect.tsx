import type { JSX } from 'react';

/** A Select over the date format presets, for a date column's "Date format" field. */

/** Props for {@link DateFormatSelect}. */
export interface DateFormatSelectProps {
  /** The current format, or undefined for automatic. */
  value?: string;
  /** Called with the chosen format, or undefined for "Automatic". */
  onChange(value: string | undefined): void;
}

/** The "Date format" Select. */
export function DateFormatSelect(_props: DateFormatSelectProps): JSX.Element {
  throw new Error('not implemented');
}
