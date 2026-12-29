/** What a cell's unsaved text belongs to, and whether that cell is still in the grid. Pure. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { sameJson } from '@openstudio/core/document';
import { shownText } from '../grid';
import type { DataGridProps, GridColumn } from './types';

/** The rows and columns a draft is checked against. */
export type DraftSource = Pick<DataGridProps, 'rows' | 'rowKey' | 'columns'>;

/** The text typed for one cell, with the row and column as they were when the edit opened. */
export interface CellDraft {
  /** The row's source index, from 0. */
  row: number;
  column: GridColumn;
  /** The identity field when the edit opened, or '' when the source had none. */
  rowKey: string;
  /** The whole row when the edit opened, its identity value included. */
  original: DataRow;
  text: string;
  /** Why the last commit was rejected. */
  error?: string;
  canReadAsText?: boolean;
}

/**
 * Whether `draft` still names the cell it was opened on: the same index, holding a row with the
 * same identity and values, and a column with the same name, type and reading format. Values
 * matter because a replaced table can reuse the old row ids. Hiding a column changes neither what
 * its text means nor where it goes, so it does not end an edit.
 */
export function draftContinues(draft: CellDraft, { rows, rowKey, columns }: DraftSource): boolean {
  const row = rows[draft.row];
  const column = columns.find(({ key }) => key === draft.column.key);
  if (!row || !column || rowKey !== draft.rowKey) return false;
  const { hidden: _now, ...identity } = column;
  const { hidden: _before, ...original } = draft.column;
  return sameJson(identity, original) && (row === draft.original || sameJson(row, draft.original));
}

/** Whether closing the editor would lose something the author typed. */
export function hasUnsavedText({ text, original, column }: CellDraft): boolean {
  return text !== shownText(original, column);
}

/** The notice title that keeps each draft's text readable after its editor has closed. */
export function unsavedDraftsTitle(drafts: readonly CellDraft[]): string {
  return drafts.map(({ text, column }) => `“${text}” in ${column.label} wasn't saved.`).join(' ');
}

/** What to do about a draft whose cell changed. It names no row, since the old number may be wrong. */
export const CHANGED_DATA_BODY =
  'The data changed during the edit. Find the cell in the current data and enter the value again.';
