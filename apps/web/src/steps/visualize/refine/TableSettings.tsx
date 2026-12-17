/** The table-wide Refine section: search, rows per page, phone layout, default sort, sticky first column and totals row. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { formatRef } from '@openstudio/core/chart-ref';
import { overflowsPhone } from '@openstudio/core/table/phone-fit';
import { totalChoices } from '@openstudio/core/table/totals';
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
      <TableTotals spec={spec} />
    </Section>
  );
}

/** Toggling the row keeps its saved choices. Clearing the last sum hides the row. */
function TableTotals({ spec }: TableSettingsProps) {
  const { apply } = useEditor();
  const choices = totalChoices(spec);
  const show = !!spec.totalRow;
  const needsChoice = !show && !choices.some((choice) => choice.selected);
  const scope = needsChoice
    ? 'Choose a column below to show totals.'
    : 'Sums include matching rows across all pages.';
  const toggle = (show: boolean) => apply({ name: 'table.setTotalRow', input: { show } });
  const setSum = (index: number, sum: boolean) => {
    const columns = choices
      .filter((choice) => (choice.index === index ? sum : choice.selected))
      .map(({ key, index }) => ({
        ref: formatRef({ kind: 'column', field: key }),
        columnIndex: index,
      }));
    if (!columns.length) return toggle(false);
    apply({ name: 'table.setTotalRow', input: { show: true, columns } });
  };
  return (
    <>
      <Checkbox
        label="Totals row"
        value={show}
        isDisabled={needsChoice}
        onChange={toggle}
        description={
          choices.length
            ? `${scope} Adding rates or numeric IDs can be misleading.`
            : 'Show a numeric column as a number, bar or heatmap to sum it.'
        }
      />
      {(show || needsChoice) && choices.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="type-label text-ink-2">Columns to sum</legend>
          <div className="flex flex-col">
            {choices.map(({ index, heading, selected }) => (
              <Checkbox
                key={index}
                label={
                  choices.some((c) => c.index !== index && c.heading === heading)
                    ? `${heading} (column ${index + 1})`
                    : heading
                }
                value={selected}
                onChange={(sum) => setSum(index, sum)}
              />
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}
