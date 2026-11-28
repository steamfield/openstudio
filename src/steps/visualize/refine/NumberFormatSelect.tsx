import type { JSX } from 'react';
import { Select } from '../../../ui';
import { formatOption, numberFormatOptions, toFormat } from './number-formats';

/** A Select over the number format presets, keeping an authored custom format. */

/** Props for {@link NumberFormatSelect}. */
export interface NumberFormatSelectProps {
  /** The accessible name; "Number format" when omitted, such as "X value format". */
  label?: string;
  /** The current format, or undefined for automatic. */
  value?: string;
  /** Called with the chosen format, or undefined for "Automatic". */
  onChange(value: string | undefined): void;
}

/** The number format Select. */
export function NumberFormatSelect({
  label = 'Number format',
  value,
  onChange,
}: NumberFormatSelectProps): JSX.Element {
  return (
    <Select
      label={label}
      options={numberFormatOptions(value)}
      value={formatOption(value)}
      onChange={(option) => onChange(toFormat(option))}
    />
  );
}
