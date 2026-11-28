/** Reading settings and column controls for the table Refine inspector. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, Section, Select } from '../../../ui';
import { TableColumnSection } from './TableColumnSection';
import {
  PHONE_LAYOUT_OPTIONS,
  ROWS_PER_PAGE_OPTIONS,
  rowsPerPage,
  type TableColumn,
} from './table-map-options';

/** Props for {@link TableRefine}. */
export interface TableRefineProps {
  /** The table being refined. */
  spec: TableSpec;
  /** Legacy prop supplied by the Refine router. */
  onChange(spec: TableSpec): void;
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

/** Reading settings followed by one section for each table column. */
export function TableRefine({ spec }: TableRefineProps): JSX.Element {
  const { apply } = useEditor();
  const [prior, setPrior] = useState(() => columnSections(spec.columns));
  const current = prior.columns === spec.columns ? prior : columnSections(spec.columns, prior);
  if (current !== prior) setPrior(current);
  const pageSize = rowsPerPage(spec);
  const pageSizes = ROWS_PER_PAGE_OPTIONS.some((option) => option.value === pageSize)
    ? ROWS_PER_PAGE_OPTIONS
    : [{ value: pageSize, label: pageSize }, ...ROWS_PER_PAGE_OPTIONS];

  return (
    <div>
      <Section title="Table columns & reading">
        <Checkbox
          label="Let readers search"
          value={!!spec.search}
          onChange={(search) => apply({ name: 'table.setSearch', input: { search } })}
        />
        <Field label="Rows per page">
          <Select
            label="Rows per page"
            value={pageSize}
            options={pageSizes}
            onChange={(value) =>
              apply({ name: 'table.setRowsPerPage', input: { rowsPerPage: Number(value) } })
            }
          />
        </Field>
        <Field label="Phone layout">
          <Select
            label="Phone layout"
            value={spec.mobileLayout ?? 'cards'}
            options={PHONE_LAYOUT_OPTIONS}
            onChange={(layout) => apply({ name: 'table.setPhoneLayout', input: { layout } })}
          />
        </Field>
      </Section>
      {current.sections.map(({ key }, index) => (
        <TableColumnSection key={key} spec={spec} index={index} />
      ))}
    </div>
  );
}
