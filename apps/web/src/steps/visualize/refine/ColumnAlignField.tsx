/** The column's alignment: automatic, left, center or right. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { formatRef } from '../../../core/chart-ref';
import type { Alignment } from '../../../core/operations/table-columns';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Segmented, type SegmentedOption } from '../../../ui';

/** Props for {@link ColumnAlignField}. */
export interface ColumnAlignFieldProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
}

const ALIGNMENT_OPTIONS: readonly SegmentedOption<Alignment>[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
];

/** The column's alignment: automatic, left, center or right. */
export function ColumnAlignField({ spec, index }: ColumnAlignFieldProps): JSX.Element {
  const { apply } = useEditor();
  const column = spec.columns[index];
  const ref = formatRef({ kind: 'column', field: column.key });

  return (
    <Field label="Alignment">
      <Segmented
        label="Alignment"
        options={ALIGNMENT_OPTIONS}
        value={column.align ?? 'auto'}
        onChange={(align) =>
          apply({ name: 'tableColumn.setAlign', input: { ref, columnIndex: index, align } })
        }
      />
    </Field>
  );
}
