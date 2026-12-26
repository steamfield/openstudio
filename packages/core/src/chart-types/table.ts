/** Build and fit behavior for tables. */

import { visibleFields } from '../composition';
import type { StudioProject } from '../project';
import { stackOutputs } from '../recipe/stack';
import { type SupportedSpec, tableOf } from '../spec-kind';
import { withStartingLayout } from '../table/starting-layout';
import { hasTotalSettings } from '../table/total-selection';
import { rowKeyOf } from './build-base';
import type { ChartTypeBehavior } from './types';

/** A fresh Table has one column per field. Only restore an unambiguous choice. */
export function restoreTableTotals(project: StudioProject, built: SupportedSpec): SupportedSpec {
  const table = tableOf(built);
  if (!table || !hasTotalSettings(project)) return built;
  const previous = tableOf(project.spec);
  const totals = new Map<string, boolean | undefined>();
  for (const { key, total } of previous?.columns ?? project.sourceColumns ?? []) {
    totals.set(key, totals.has(key) ? false : total);
  }
  if (!previous) for (const key of stackOutputs(project.recipe)) totals.delete(key);
  return {
    ...table,
    ...(previous?.totalRow && { totalRow: previous.totalRow }),
    columns: table.columns.map((column) => {
      const stored = project.columns?.[column.key]?.tableColumn;
      const total = totals.has(column.key) ? totals.get(column.key) : stored ? stored.total : false;
      return total === undefined ? column : { ...column, total };
    }),
  };
}

/** The table implementation. */
export const tableBehaviors: Record<'table', ChartTypeBehavior> = {
  table: {
    fits: () => undefined,
    build(spec) {
      return withStartingLayout({
        data: spec.data,
        fields: spec.fields,
        chrome: spec.chrome,
        theme: spec.theme,
        watermark: spec.watermark,
        animation: spec.animation,
        type: 'table',
        rowKey: rowKeyOf(spec),
        search: true,
        pagination: { pageSize: 10 },
        columns: visibleFields(spec).map((field) => ({
          key: field,
          label: field,
          sortable: true,
        })),
      });
    },
  },
};
