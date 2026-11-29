/** The Refine controls for one table column. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { formatRef } from '../../../core/chart-ref';
import { fieldType } from '../../../core/document';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Checkbox, Field, Section, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { ColumnAlignField } from './ColumnAlignField';
import { ColumnWidthField } from './ColumnWidthField';
import { NumberFormatSelect } from './NumberFormatSelect';
import { ShowAsField } from './ShowAsField';
import { columnPriority, PRIORITY_OPTIONS } from './table-map-options';

/** Props for {@link TableColumnSection}. */
export interface TableColumnSectionProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
}

/** Heading, Show as, alignment, width, priority, sorting and position for one column, with a number format for numeric fields. */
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
      <ShowAsField spec={spec} index={index} />
      <ColumnAlignField spec={spec} index={index} />
      <ColumnWidthField spec={spec} index={index} />
      {numeric && (
        <Field label="Number format">
          <NumberFormatSelect
            value={column.format}
            onChange={(format) =>
              apply({ name: 'tableColumn.setFormat', input: { ...target, format } })
            }
          />
        </Field>
      )}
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
