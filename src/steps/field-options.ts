import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { type FieldType, fieldType } from '../core/document';
import type { IconName, SelectOption } from '../ui';

/**
 * Field pickers: one option per field with its type icon, plus the "no field"
 * sentinel. React Aria keys cannot be empty, so no option value is ''; a missing
 * field is {@link NONE}. Pure.
 */

/** The option value that stands for no field. */
export const NONE = '__none__';

const TYPE_ICONS: Record<FieldType, IconName> = {
  number: 'hash',
  date: 'calendar-blank',
  text: 'text-t',
};

/** One option per name in `names`, labelled by the name, with the icon of its field type. */
export function fieldOptions(
  rows: DataRow[],
  fields: Record<string, FieldMetadata> | undefined,
  names: readonly string[],
): SelectOption<string>[] {
  return names.map((name) => ({
    value: name,
    label: name,
    icon: TYPE_ICONS[fieldType(rows, name, fields)],
  }));
}

/** `options` after a first option, {@link NONE} labelled `label`, such as "None" or "One color". */
export function withNone(
  options: readonly SelectOption<string>[],
  label: string,
): SelectOption<string>[] {
  return [{ value: NONE, label }, ...options];
}

/** The option value for `field`: the field itself, or {@link NONE} for '' and undefined. */
export function toOption(field?: string): string {
  return field ? field : NONE;
}

/** The field an option value stands for, or undefined for {@link NONE}. */
export function fromOption(value: string): string | undefined {
  return value === NONE ? undefined : value;
}
