/** Totals follow column settings, including settings off the current table. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import type { StudioProjectV2 } from '../project-format/types';
import { tableOf } from '../spec-kind';
import { totalChoices } from './totals';

/** No flags anywhere means an older table that sums all eligible columns by default. */
export function hasTotalSettings(project: StudioProjectV2): boolean {
  return !!(
    tableOf(project.spec)?.columns.some((column) => column.total !== undefined) ||
    project.sourceColumns?.some((column) => column.total !== undefined) ||
    Object.values(project.columns ?? {}).some((meta) => meta.tableColumn?.total !== undefined)
  );
}

/** A cleared selection must never fall back to summing another numeric column. */
export function reconcileTotals(project: StudioProjectV2, next: TableSpec): TableSpec {
  const previous = tableOf(project.spec);
  if (!next.totalRow || !previous?.totalRow || !hasTotalSettings(project)) return next;
  if (previous.columns === next.columns && previous.data === next.data) return next;
  if (totalChoices(next).some((choice) => choice.selected)) return next;
  if (!totalChoices(previous).some((choice) => choice.selected)) return next;
  const { totalRow: _old, ...off } = next;
  return off;
}

/** Derived columns have no source entry to keep their choice while viewing another
 * chart type. Store that flag until the field is shown in a table again. */
export function rememberDerivedTotals(
  project: StudioProjectV2,
  next: TableSpec | null,
  sourceKeys: ReadonlySet<string>,
): StudioProjectV2 {
  const previous = tableOf(project.spec);
  if (!!previous === !!next) return project;
  const columns = { ...project.columns };
  let changed = false;
  for (const { key, total } of previous?.columns ?? next?.columns ?? []) {
    if (sourceKeys.has(key) || total === undefined) continue;
    const meta = columns[key];
    if (previous) {
      columns[key] = { ...meta, tableColumn: { ...meta?.tableColumn, total } };
    } else if (meta?.tableColumn?.total !== undefined) {
      const { tableColumn, ...rest } = meta;
      const { total: _flag, ...other } = tableColumn;
      if (Object.keys(other).length) rest.tableColumn = other;
      if (Object.keys(rest).length) columns[key] = rest;
      else delete columns[key];
    } else continue;
    changed = true;
  }
  return changed ? { ...project, columns } : project;
}

/** Also used by replacement review, whose agent-facing notices must omit private names. */
export function totalSelectionNotice(
  before: StudioProjectV2,
  after: StudioProjectV2,
): string | undefined {
  const next = tableOf(after.spec);
  if (next && !next.totalRow && tableOf(before.spec)?.totalRow && hasTotalSettings(before))
    return 'Totals are off because no selected numeric column is shown. Choose columns to total in Refine.';
}
