import type { JSX } from 'react';
import { Select } from '../../../ui';
import { dateFormatOptions, dateFormatValue } from './date-formats';
import { toFormat } from './number-formats';

/** A Select over the date format presets, for a date column's "Date format" field. */

/** Props for {@link DateFormatSelect}. */
export interface DateFormatSelectProps {
  /** The current format, or undefined for automatic. */
  value?: string;
  /** Called with the chosen format, or undefined for "Automatic". */
  onChange(value: string | undefined): void;
}

/** The "Date format" Select. */
export function DateFormatSelect({ value, onChange }: DateFormatSelectProps): JSX.Element {
  return (
    <Select
      label="Date format"
      options={dateFormatOptions(value)}
      value={dateFormatValue(value)}
      onChange={(option) => onChange(toFormat(option))}
    />
  );
}
