/** The table-wide Refine section: search, rows per page and phone layout. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, Section, Select } from '../../../ui';
import { PHONE_LAYOUT_OPTIONS, ROWS_PER_PAGE_OPTIONS, rowsPerPage } from './table-map-options';

/** Props for {@link TableSettings}. */
export interface TableSettingsProps {
  /** The table being refined. */
  spec: TableSpec;
}

/** Settings that apply to the whole table. */
export function TableSettings({ spec }: TableSettingsProps): JSX.Element {
  const { apply } = useEditor();
  const pageSize = rowsPerPage(spec);
  const pageSizes = ROWS_PER_PAGE_OPTIONS.some((option) => option.value === pageSize)
    ? ROWS_PER_PAGE_OPTIONS
    : [{ value: pageSize, label: pageSize }, ...ROWS_PER_PAGE_OPTIONS];

  return (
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
  );
}
