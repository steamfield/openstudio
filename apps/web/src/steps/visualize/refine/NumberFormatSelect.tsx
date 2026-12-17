import type { JSX } from 'react';
import { Select } from '../../../ui';
import { type FormatSample, formatOption, numberFormatOptions, toFormat } from './number-formats';

/** A Select over the number format presets, keeping an authored custom format. */

/** Props for {@link NumberFormatSelect}. */
export interface NumberFormatSelectProps extends FormatSample {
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
  spec,
  field,
  onChange,
}: NumberFormatSelectProps): JSX.Element {
  return (
    <Select
      label={label}
      options={numberFormatOptions(value, { spec, field })}
      value={formatOption(value)}
      onChange={(option) => onChange(toFormat(option))}
    />
  );
}
