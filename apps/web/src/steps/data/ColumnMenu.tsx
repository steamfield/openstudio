/**
 * A source column's menu in the Data grid: "Read as" Text, Number or Date; for number and date
 * columns the formats the column could be read in; "Sort" smallest or largest first; then Rename,
 * Hide or Show, and Delete. Every
 * choice but Rename applies one operation as one undo step; Rename asks the header to open its
 * dialog.
 */

import type { FieldType } from '@openstudio/core/document';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { readValue } from '@openstudio/core/reading/cells';
import { formatExample } from '@openstudio/core/reading/format-label';
import { numberText, PLAIN_NUMBER } from '@openstudio/core/reading/numbers';
import type { ColumnFormat, ColumnReading, DatePattern } from '@openstudio/core/reading/types';
import type { JSX, ReactElement } from 'react';
import { Menu, type MenuItem, type MenuSection } from '../../ui';

/** Props for {@link ColumnMenu}. */
export interface ColumnMenuProps {
  /** The column's name in the source. */
  column: string;
  /** The column's field type. */
  type: FieldType;
  /** The format the column is read with now: its stored format, else today's strict one. */
  current: ColumnFormat;
  /** Every row's value of the column, written as text in `current`. */
  texts: readonly string[];
  /** What reading `texts` afresh finds, so "Read as" picks the format the values read in. */
  reading: ColumnReading;
  /** The header button that opens the menu. */
  trigger: ReactElement;
  /** Whether the column is hidden from the chart and readers, so the menu offers Show. */
  hidden: boolean;
  /** Opens the rename dialog for the column. */
  onRename(): void;
  /** Applies one operation as one undo step; false when it is refused. */
  onApply(call: TypedOperationCall): boolean;
}

const READ_AS: readonly { type: FieldType; label: string }[] = [
  { type: 'text', label: 'Text' },
  { type: 'number', label: 'Number' },
  { type: 'date', label: 'Date' },
];

/** Every date pattern, in the order the Format section lists them. */
const DATE_PATTERNS = Object.keys({
  YYYY: true,
  'YYYY-MM': true,
  'MM/YYYY': true,
  'MMM YYYY': true,
  'MMMM YYYY': true,
  'YYYY Qq': true,
  'Qq YYYY': true,
  'YYYY-Qq': true,
  ISO: true,
  'DD/MM/YYYY': true,
  'MM/DD/YYYY': true,
  'DD.MM.YYYY': true,
  'D MMM YYYY': true,
  'MMM D, YYYY': true,
} satisfies Record<DatePattern, true>) as DatePattern[];

/** The number formats always offered besides the current one: plain, comma groups, decimal comma. */
const NUMBER_FORMATS: readonly ColumnFormat[] = [
  { type: 'number', number: PLAIN_NUMBER },
  { type: 'number', number: { ...PLAIN_NUMBER, group: ',' } },
  { type: 'number', number: { ...PLAIN_NUMBER, decimal: ',', group: '.' } },
];

/**
 * The format to read the column as `type` with: what a fresh reading found for that type, as a
 * full reading or a near miss; none for text or when the values do not read as `type`, which
 * leaves today's strict reading to refuse with the cell sentence.
 */
function readAsFormat(type: FieldType, reading: ColumnReading): ColumnFormat | undefined {
  if (type === 'text') return undefined;
  if (reading.format.type === type) return reading.format;
  if (reading.nearMiss?.format.type === type) return reading.nearMiss.format;
  return undefined;
}

/**
 * The formats offered for a column read with `current`: for numbers the current format, plain,
 * "1,234.5" and "1.234,5"; for dates every pattern that reads all of the column's non-empty
 * `texts`; none for text.
 */
function formatChoices(current: ColumnFormat, texts: readonly string[]): ColumnFormat[] {
  if (current.type === 'text') return [];
  if (current.type === 'number') {
    const unique = new Map(
      [current, ...NUMBER_FORMATS].map((format) => [formatKey(format), format]),
    );
    return [...unique.values()];
  }
  const written = texts.filter((text) => text !== '');
  return DATE_PATTERNS.map((date): ColumnFormat => ({ type: 'date', date })).filter((format) =>
    written.every((text) => readValue(text, format) !== undefined),
  );
}

/** A key equal for equal formats, whatever order their fields were written in. */
function formatKey(format: ColumnFormat): string {
  if (format.type === 'text') return 'text';
  if (format.type === 'date') return `date ${format.date}`;
  const { decimal, group, prefix, suffix, parensNegative } = format.number;
  return `number ${JSON.stringify([decimal, group, prefix, suffix, parensNegative])}`;
}

/** A format choice's item text: its example, or for today's strict formats how they write a value. */
function choiceLabel(format: ColumnFormat): string {
  if (format.type === 'date' && format.date === 'ISO') return 'YYYY-MM-DD';
  return formatExample(format) ?? numberText(1234.5, PLAIN_NUMBER);
}

/** "Smallest first" and "Largest first": each replaces the recipe's one sort with a sort on this column. */
function sortSection({ column, onApply }: ColumnMenuProps): MenuSection {
  const sortBy = (direction: 'ascending' | 'descending') =>
    onApply({ name: 'recipe.setSort', input: { by: [{ column, direction }] } });
  return {
    id: 'sort',
    title: 'Sort',
    items: [
      { id: 'sort-ascending', label: 'Smallest first', onAction: () => sortBy('ascending') },
      { id: 'sort-descending', label: 'Largest first', onAction: () => sortBy('descending') },
    ],
  };
}

/** Rename, Hide or Show, and Delete: the changes to the column itself. */
function columnSection({ column, hidden, onRename, onApply }: ColumnMenuProps): MenuSection {
  const items: MenuItem[] = [
    { id: 'rename', label: 'Rename', onAction: onRename },
    {
      id: 'visibility',
      label: hidden ? 'Show' : 'Hide',
      onAction: () => onApply({ name: 'data.setColumnHidden', input: { column, hidden: !hidden } }),
    },
    {
      id: 'delete',
      label: 'Delete',
      isDanger: true,
      onAction: () => onApply({ name: 'data.deleteColumn', input: { column } }),
    },
  ];
  return { id: 'column', items };
}

/** The "Read as" and "Format" sections for the column. */
function readingSections(props: ColumnMenuProps): MenuSection[] {
  const { column, type, current, texts, reading, onApply } = props;
  const setType = (next: FieldType, format: ColumnFormat | undefined) =>
    onApply({
      name: 'data.setColumnType',
      input: { column, type: next, ...(format && { format }) },
    });
  const readAs: MenuItem[] = READ_AS.map((choice) => ({
    id: `read-as-${choice.type}`,
    label: choice.label,
    onAction: () => setType(choice.type, readAsFormat(choice.type, reading)),
  }));
  const formats: MenuItem[] = formatChoices(current, texts).map((format) => ({
    id: `format-${formatKey(format)}`,
    label: choiceLabel(format),
    onAction: () => setType(type, format),
    ...(formatKey(format) === formatKey(current) && { meta: 'Current' }),
  }));
  const sections: MenuSection[] = [{ id: 'read-as', title: 'Read as', items: readAs }];
  if (formats.length) sections.push({ id: 'format', title: 'Format', items: formats });
  return sections;
}

/**
 * The column menu opened from `trigger`, with "Read as", for number and date columns "Format",
 * and the Rename, Hide or Show, and Delete items.
 * @throws Never: a refused reading is reported by `onApply` beside the column header.
 */
export function ColumnMenu(props: ColumnMenuProps): JSX.Element {
  const sections = [...readingSections(props), sortSection(props), columnSection(props)];
  return <Menu label={`${props.column} column`} trigger={props.trigger} sections={sections} />;
}
