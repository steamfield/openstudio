/** The table-wide Refine section: search, rows per page, phone layout, default sort, sticky first column and totals row. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { overflowsPhone } from '@openstudio/core/table/phone-fit';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, Section, Segmented, Select, type SelectOption } from '../../../ui';
import { PHONE_LAYOUT_OPTIONS, ROWS_PER_PAGE_OPTIONS, rowsPerPage } from './table-map-options';

/** Props for {@link TableSettings}. */
export interface TableSettingsProps {
  /** The table being refined. */
  spec: TableSpec;
}

/** The help under Phone layout when Horizontal scroll would run past a phone's width. */
const PHONE_OVERFLOW_HINT =
  'This table is wider than a phone. Priority columns + details keeps it readable.';

const DATA_ORDER = '';
const DIRECTION_OPTIONS = [
  { value: 'asc', label: 'Ascending' },
  { value: 'desc', label: 'Descending' },
] as const;

/** "Data order", then each shown column once, by heading. */
function sortOptions(spec: TableSpec): SelectOption<string>[] {
  const shown = spec.columns.filter(
    (column, position) => spec.columns.findIndex((other) => other.key === column.key) === position,
  );
  return [
    { value: DATA_ORDER, label: 'Data order' },
    ...shown.map((column) => ({ value: column.key, label: column.label || column.key })),
  ];
}

/** Settings that apply to the whole table. */
export function TableSettings({ spec }: TableSettingsProps): JSX.Element {
  const { apply } = useEditor();
  const { sort } = spec;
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
      <Field label="Phone layout" help={overflowsPhone(spec) ? PHONE_OVERFLOW_HINT : undefined}>
        <Select
          label="Phone layout"
          value={spec.mobileLayout ?? 'cards'}
          options={PHONE_LAYOUT_OPTIONS}
          onChange={(layout) => apply({ name: 'table.setPhoneLayout', input: { layout } })}
        />
      </Field>
      <Field label="Default sort">
        <Select
          label="Default sort"
          value={spec.sort?.column ?? DATA_ORDER}
          options={sortOptions(spec)}
          onChange={(column) =>
            apply({
              name: 'table.setSort',
              input: {
                column: column === DATA_ORDER ? null : column,
                direction: spec.sort?.direction ?? 'desc',
              },
            })
          }
        />
      </Field>
      {sort && (
        <Field label="Sort direction">
          <Segmented
            label="Sort direction"
            options={DIRECTION_OPTIONS}
            value={sort.direction}
            onChange={(direction) =>
              apply({ name: 'table.setSort', input: { column: sort.column, direction } })
            }
          />
        </Field>
      )}
      <Checkbox
        label="Sticky first column"
        value={!!spec.stickyFirstColumn}
        onChange={(sticky) => apply({ name: 'table.setStickyFirstColumn', input: { sticky } })}
      />
      <Checkbox
        label="Totals row"
        value={!!spec.totalRow}
        onChange={(show) => apply({ name: 'table.setTotalRow', input: { show } })}
      />
    </Section>
  );
}
