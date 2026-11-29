/**
 * The table's columns in Refine. Scaffold: one section per column, as Refine showed them before
 * the reorderable list; 3/a replaces it with the list.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { TableColumnSection } from './TableColumnSection';
import type { TableColumn } from './table-map-options';

/** Props for {@link TableColumnList}. */
export interface TableColumnListProps {
  /** The table being refined. */
  spec: TableSpec;
}

interface ColumnSectionKey {
  column: TableColumn;
  key: number;
}

interface ColumnSections {
  columns: TableSpec['columns'];
  sections: ColumnSectionKey[];
  nextKey: number;
}

function groupSections<Key>(
  sections: ColumnSectionKey[],
  groupBy: (column: TableColumn) => Key,
): Map<Key, ColumnSectionKey[]> {
  const groups = new Map<Key, ColumnSectionKey[]>();
  for (const section of sections) {
    const key = groupBy(section.column);
    const group = groups.get(key);
    if (group) group.push(section);
    else groups.set(key, [section]);
  }
  return groups;
}

function columnSections(columns: TableSpec['columns'], previous?: ColumnSections): ColumnSections {
  const prior = previous?.sections ?? [];
  // A move keeps the column objects. An edit replaces one object, so reuse its remaining key by field.
  const byColumn = groupSections(prior, (column) => column);
  const retained = columns.map((column) => byColumn.get(column)?.shift());
  const used = new Set(retained);
  const byField = groupSections(
    prior.filter((section) => !used.has(section)),
    (column) => column.key,
  );
  let nextKey = previous?.nextKey ?? 0;
  const sections = columns.map((column, index) => ({
    column,
    key: retained[index]?.key ?? byField.get(column.key)?.shift()?.key ?? nextKey++,
  }));
  return { columns, sections, nextKey };
}

/** One section for each table column, keyed so an open section stays open through a move. */
export function TableColumnList({ spec }: TableColumnListProps): JSX.Element {
  const [prior, setPrior] = useState(() => columnSections(spec.columns));
  const current = prior.columns === spec.columns ? prior : columnSections(spec.columns, prior);
  if (current !== prior) setPrior(current);
  return (
    <>
      {current.sections.map(({ key }, index) => (
        <TableColumnSection key={key} spec={spec} index={index} />
      ))}
    </>
  );
}
