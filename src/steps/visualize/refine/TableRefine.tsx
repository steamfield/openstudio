import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { Checkbox, Field, Section, Select } from '../../../ui';
import { TableColumnSection } from './TableColumnSection';
import {
  PHONE_LAYOUT_OPTIONS,
  ROWS_PER_PAGE_OPTIONS,
  rowsPerPage,
  withRowsPerPage,
} from './table-map-options';

/** Props for {@link TableRefine}. */
export interface TableRefineProps {
  /** The table being refined. */
  spec: TableSpec;
  /** Commits the edited table as one undoable change. */
  onChange(spec: TableSpec): void;
}

/** Reading settings followed by one section for each table column. */
export function TableRefine({ spec, onChange }: TableRefineProps): JSX.Element {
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
          onChange={(search) => onChange({ ...spec, search })}
        />
        <Field label="Rows per page">
          <Select
            label="Rows per page"
            value={pageSize}
            options={pageSizes}
            onChange={(value) => onChange(withRowsPerPage(spec, value))}
          />
        </Field>
        <Field label="Phone layout">
          <Select
            label="Phone layout"
            value={spec.mobileLayout ?? 'cards'}
            options={PHONE_LAYOUT_OPTIONS}
            onChange={(mobileLayout) => onChange({ ...spec, mobileLayout })}
          />
        </Field>
      </Section>
      {spec.columns.map((column, index) => (
        <TableColumnSection key={column.key} spec={spec} index={index} onChange={onChange} />
      ))}
    </div>
  );
}
