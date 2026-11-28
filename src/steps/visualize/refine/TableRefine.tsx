/** Reading settings and column controls for the table Refine inspector. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, Section, Select } from '../../../ui';
import { TableColumnSection } from './TableColumnSection';
import { PHONE_LAYOUT_OPTIONS, ROWS_PER_PAGE_OPTIONS, rowsPerPage } from './table-map-options';

/** Props for {@link TableRefine}. */
export interface TableRefineProps {
  /** The table being refined. */
  spec: TableSpec;
  /** Legacy prop supplied by the Refine router. */
  onChange(spec: TableSpec): void;
}

/** Reading settings followed by one section for each table column. */
export function TableRefine({ spec }: TableRefineProps): JSX.Element {
  const { apply } = useEditor();
  const pageSize = rowsPerPage(spec);
  const pageSizes = ROWS_PER_PAGE_OPTIONS.some((option) => option.value === pageSize)
    ? ROWS_PER_PAGE_OPTIONS
    : [{ value: pageSize, label: pageSize }, ...ROWS_PER_PAGE_OPTIONS];
  const fieldOccurrences = new Map<string, number>();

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
      {spec.columns.map((column, index) => {
        const occurrence = fieldOccurrences.get(column.key) ?? 0;
        fieldOccurrences.set(column.key, occurrence + 1);
        return (
          <TableColumnSection
            key={JSON.stringify([column.key, occurrence])}
            spec={spec}
            index={index}
          />
        );
      })}
    </div>
  );
}
