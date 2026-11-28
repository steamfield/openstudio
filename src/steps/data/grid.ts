import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import type { FieldType } from '../../core/document';
import type { SelectOption } from '../../ui';

const PAGE_SIZE = 20;

/** The source field types and their icons. */
export const TYPE_OPTIONS: readonly SelectOption<FieldType>[] = [
  { value: 'text', label: 'Text', icon: 'text-t' },
  { value: 'number', label: 'Number', icon: 'hash' },
  { value: 'date', label: 'Date', icon: 'calendar-blank' },
];

/** The grid's columns in first-seen order across sparse rows, without identity fields. */
export function gridColumns(data: DataRow[], fields?: Record<string, FieldMetadata>): string[] {
  return [...new Set(data.flatMap(Object.keys))].filter(
    (key) => fields?.[key]?.role !== 'identity',
  );
}

/** The first row index of `page` with pages of `size` (20), clamped to the available pages. */
export function pageStart(page: number, length: number, size = PAGE_SIZE): number {
  return Math.max(0, Math.min(page, Math.ceil(length / size) - 1)) * size;
}

/** The page's range, such as "21–30 of 30", or "0–0 of 0" with no rows. */
export function pageLabel(start: number, length: number, size = PAGE_SIZE): string {
  return `${length ? start + 1 : 0}–${Math.min(start + size, length)} of ${length}`;
}
