import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { fieldType } from '../../../core/document';
import { Button, Checkbox, Field, Section, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { NumberFormatSelect } from './NumberFormatSelect';
import {
  CELL_VISUALIZATION_OPTIONS,
  cellVisualization,
  columnPriority,
  moveColumnEarlier,
  PRIORITY_OPTIONS,
  type TableColumn,
  withCellVisualization,
} from './table-map-options';

/** Props for {@link TableColumnSection}. */
export interface TableColumnSectionProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
  /** Commits the edited table. */
  onChange(spec: TableSpec): void;
}

/** Heading, priority, sorting and position for one column, with formatting for numeric fields. */
export function TableColumnSection({
  spec,
  index,
  onChange,
}: TableColumnSectionProps): JSX.Element {
  const column = spec.columns[index];
  const heading = column.label ?? column.key;
  const numeric = fieldType(spec.data, column.key, spec.fields) === 'number';
  const setColumn = (next: TableColumn) =>
    onChange({ ...spec, columns: spec.columns.map((item, i) => (i === index ? next : item)) });

  return (
    <Section title={heading} meta="Column" defaultExpanded={false}>
      <Field label="Column heading">
        <DraftTextField
          label="Column heading"
          value={heading}
          onCommit={(label) => setColumn({ ...column, label })}
        />
      </Field>
      <Field label="Mobile priority">
        <Select
          label="Mobile priority"
          options={PRIORITY_OPTIONS}
          value={`${columnPriority(column, index)}`}
          onChange={(priority) => setColumn({ ...column, priority: Number(priority) as 1 | 2 | 3 })}
        />
      </Field>
      <Checkbox
        label="Allow sorting"
        value={column.sortable !== false}
        onChange={(sortable) => setColumn({ ...column, sortable })}
      />
      {numeric && (
        <>
          <Field label="Number format">
            <NumberFormatSelect
              value={column.format}
              onChange={(format) => setColumn({ ...column, format })}
            />
          </Field>
          <Field label="Cell visualization">
            <Select
              label="Cell visualization"
              options={CELL_VISUALIZATION_OPTIONS}
              value={cellVisualization(column)}
              onChange={(value) => setColumn(withCellVisualization(column, value))}
            />
          </Field>
        </>
      )}
      <div>
        <Button isDisabled={index === 0} onPress={() => onChange(moveColumnEarlier(spec, index))}>
          Move column earlier
        </Button>
      </div>
    </Section>
  );
}
