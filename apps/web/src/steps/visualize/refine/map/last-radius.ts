/**
 * The radius range a symbol map last had while sized by a column, read from the undo history, so
 * Size by can put it back when the author returns from One size to a column. One size keeps no
 * radius in the spec (OpenChart has no size scale without a size column), so the history is the
 * only place the author's range still is; it lasts as long as the history does. Pure.
 */
import type { NamedHistory } from '@openstudio/core/history';
import { mapOf } from '@openstudio/core/spec-kind';

/** The newest radius range in `history`'s past, or undefined when it holds none. */
export function lastRadius(history: NamedHistory): [number, number] | undefined {
  for (let index = history.past.length - 1; index >= 0; index -= 1) {
    const entry = history.past[index];
    const range = entry && mapOf(entry.project.spec)?.points?.size?.scale?.range;
    if (Array.isArray(range) && range.length === 2) {
      const [smallest, largest] = range;
      if (typeof smallest === 'number' && typeof largest === 'number') return [smallest, largest];
    }
  }
  return undefined;
}
