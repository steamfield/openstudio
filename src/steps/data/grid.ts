import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import type { FieldType } from '../../document';
import type { SelectOption } from '../../ui';

/**
 * Lane a. The source grid's columns and paging. Pure: ports DataEditor.tsx:16-19
 * and :103-121. `TYPE_OPTIONS` is declared with its final type; lane a fills it.
 */

/** text "Text" (`text-t`), number "Number" (`hash`), date "Date" (`calendar-blank`). */
export const TYPE_OPTIONS: readonly SelectOption<FieldType>[] = [];

/** The grid's columns: every key in first-seen order across sparse rows, without identity fields. */
export function gridColumns(data: DataRow[], fields?: Record<string, FieldMetadata>): string[] {
  void data;
  void fields;
  throw new Error('not implemented');
}

/** The first row index of `page` with pages of `size` (20), clamped to the last page. */
export function pageStart(page: number, length: number, size?: number): number {
  void page;
  void length;
  void size;
  throw new Error('not implemented');
}

/** The page's range: "21–30 of 30", and "0–0 of 0" with no rows. Pages are `size` (20) rows. */
export function pageLabel(start: number, length: number, size?: number): string {
  void start;
  void length;
  void size;
  throw new Error('not implemented');
}
