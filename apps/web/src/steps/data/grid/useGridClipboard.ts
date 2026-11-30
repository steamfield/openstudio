/**
 * The Data grid's native `copy` and `paste` handlers: a copy puts the selected range's TSV on the
 * clipboard and a paste writes the pasted block in one `data.setCells` call, both through
 * `clipboard.ts`.
 */

import { type ClipboardEvent, type RefObject, useCallback } from 'react';
import { isTextEntry } from '../../../shared/text-entry';
import { cellAddress } from '../grid';
import { pasteCall, rangeText } from './clipboard';
import { bounds, contains } from './selection';
import type { DataGridProps } from './types';
import { type GridRange, useLatest } from './useGridSelection';

/**
 * Copy and paste on a cell: a copy puts the selected range's TSV on the clipboard, and a paste
 * writes the pasted block from the range's top left (or the cell, when it is outside the range)
 * and stops the Data step's own paste listener from opening the import dialog. Text fields keep
 * their own copy and paste.
 * @throws Never.
 */
export function useGridClipboard(props: DataGridProps, { current }: GridRange) {
  const latest: RefObject<DataGridProps> = useLatest(props);
  const onCopy = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      const { rows, columns } = latest.current;
      const range = current.current;
      if (isTextEntry(event.target) || !range || !cellAddress(event.target as Element, columns))
        return;
      event.clipboardData.setData('text/plain', rangeText(rows, columns, range));
      event.preventDefault();
    },
    [latest, current],
  );
  const onPaste = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      const { rows, columns, onApply } = latest.current;
      const at = cellAddress(event.target as Element, columns);
      const text = event.clipboardData.getData('text/plain');
      if (isTextEntry(event.target) || !at || !text) return;
      event.preventDefault();
      event.stopPropagation();
      const range = current.current;
      const corner =
        range && contains(range, at) ? bounds(range) : { top: at.row, left: at.column };
      onApply(pasteCall(text, { row: corner.top, column: corner.left }, rows, columns));
    },
    [latest, current],
  );
  return { onCopy, onPaste };
}
