/** The sort step kind: its saved shape, columns, run, label and rename. */

import { ProjectFormatError } from '../../errors';
import { isPlainObjectList } from '../../project-format/fields';
import { sortRows } from '../sort';
import type { SortKey } from '../types';
import { renamedName, type StepKind, type StepOf } from './types';

const SORT_DIRECTIONS: readonly unknown[] = ['ascending', 'descending'];

/** "revenue, largest first"; ascending reads "smallest first". */
function sortKeyText({ column, direction }: SortKey): string {
  return `${column}, ${direction === 'descending' ? 'largest first' : 'smallest first'}`;
}

/**
 * The `sort` step kind.
 * @throws ProjectFormatError from `after` when a sort key reads a missing column.
 * @throws TypeError from `run` when a cell cannot be converted to text.
 */
export const sortKind: StepKind<StepOf<'sort'>> = {
  kind: 'sort',
  fieldNames: ['by'],
  isFields(step) {
    return (
      isPlainObjectList(step.by) &&
      step.by.length > 0 &&
      step.by.every(
        (key) => typeof key.column === 'string' && SORT_DIRECTIONS.includes(key.direction),
      )
    );
  },
  reads: (step) => [...new Set(step.by.map(({ column }) => column))],
  writes: () => [],
  columns: (_step, before) => before,
  after(step, before) {
    if (step.by.some(({ column }) => !before.columns.has(column)))
      throw new ProjectFormatError('The sort field is missing from the source.');
    return before;
  },
  run: (rows, step) => sortRows(rows, step),
  label: (step) => `Sorted: ${step.by.map(sortKeyText).join(', then ')}`,
  renamed: (step, rename) => ({
    ...step,
    by: step.by.map((key) => ({ ...key, column: renamedName(key.column, rename) })),
  }),
};
