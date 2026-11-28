/** The Refine controls for one table column. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { formatRef } from '../../../core/chart-ref';
import { fieldType } from '../../../core/document';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Checkbox, Field, Section, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { NumberFormatSelect } from './NumberFormatSelect';
import {
  CELL_VISUALIZATION_OPTIONS,
  cellVisualization,
  columnPriority,
  PRIORITY_OPTIONS,
} from './table-map-options';

/** Props for {@link TableColumnSection}. */
export interface TableColumnSectionProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
}

/** Heading, priority, sorting and position for one column, with formatting for numeric fields. */
export function TableColumnSection({ spec, index }: TableColumnSectionProps): JSX.Element {
  const { apply } = useEditor();
  const column = spec.columns[index];
  const target = { ref: formatRef({ kind: 'column', field: column.key }), columnIndex: index };
  const heading = column.label ?? column.key;
  const numeric = fieldType(spec.data, column.key, spec.fields) === 'number';

  return (
    <Section title={heading} meta="Column" defaultExpanded={false}>
      <Field label="Column heading">
        <DraftTextField
          label="Column heading"
          value={heading}
          onCommit={(heading) =>
            apply({ name: 'tableColumn.setHeading', input: { ...target, heading } })
          }
        />
      </Field>
      <Field label="Mobile priority">
        <Select
          label="Mobile priority"
          options={PRIORITY_OPTIONS}
          value={`${columnPriority(column, index)}`}
          onChange={(priority) =>
            apply({
              name: 'tableColumn.setPriority',
              input: { ...target, priority: Number(priority) },
            })
          }
        />
      </Field>
      <Checkbox
        label="Allow sorting"
        value={column.sortable !== false}
        onChange={(sortable) =>
          apply({ name: 'tableColumn.setSortable', input: { ...target, sortable } })
        }
      />
      {numeric && (
        <>
          <Field label="Number format">
            <NumberFormatSelect
              value={column.format}
              onChange={(format) =>
                apply({ name: 'tableColumn.setFormat', input: { ...target, format } })
              }
            />
          </Field>
          <Field label="Cell visualization">
            <Select
              label="Cell visualization"
              options={CELL_VISUALIZATION_OPTIONS}
              value={cellVisualization(column)}
              onChange={(visualization) =>
                apply({
                  name: 'tableColumn.setCellVisualization',
                  input: { ...target, visualization },
                })
              }
            />
          </Field>
        </>
      )}
      <div>
        <Button
          isDisabled={index === 0}
          onPress={() => apply({ name: 'tableColumn.moveEarlier', input: target })}
        >
          Move column earlier
        </Button>
      </div>
    </Section>
  );
}
