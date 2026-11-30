import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { type FieldType, fieldType } from '@openstudio/core/document';
import type { IconName, SelectOption } from '../ui';

/**
 * Field pickers: one option per field with its type icon, plus the "no field"
 * sentinel. React Aria keys cannot be empty, so no option value is ''; a missing
 * field is {@link NONE}. Pure.
 */

/** The option value that stands for no field. */
export const NONE = '__none__';

/**
 * A value spelled like {@link NONE} with any number of extra leading underscores. Such a value
 * gets one more underscore as an option, so no option can equal NONE or another option.
 */
const NONE_LIKE = /^_*__none__$/;

function escaped(value: string): string {
  return NONE_LIKE.test(value) ? `_${value}` : value;
}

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

/**
 * `options` after a first option, {@link NONE} labelled `label`, such as "None" or "One color".
 * Pair it with {@link toOption} and {@link fromOption}, which read the same escaping.
 */
export function withNone(
  options: readonly SelectOption<string>[],
  label: string,
): SelectOption<string>[] {
  return [
    { value: NONE, label },
    ...options.map((option) => ({ ...option, value: escaped(option.value) })),
  ];
}

/** The option value for `field`: the field itself, or {@link NONE} for '' and undefined. */
export function toOption(field?: string): string {
  return field ? escaped(field) : NONE;
}

/** The field an option value stands for, or undefined for {@link NONE}. */
export function fromOption(value: string): string | undefined {
  if (value === NONE) return undefined;
  return NONE_LIKE.test(value) ? value.slice(1) : value;
}
