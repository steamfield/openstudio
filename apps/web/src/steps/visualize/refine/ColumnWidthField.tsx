/** The column's width in pixels, empty for automatic. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { formatRef } from '@openstudio/core/chart-ref';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, NumberField } from '../../../ui';

/** Props for {@link ColumnWidthField}. */
export interface ColumnWidthFieldProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
}

const PIXEL_WIDTH = /^(\d+)px$/;

/** The pixel count of a stored width such as "120px", or null for any other value. */
function pixelsOf(width: string | undefined): number | null {
  const match = width === undefined ? null : PIXEL_WIDTH.exec(width);
  return match ? Number(match[1]) : null;
}

/** The column's width in pixels, empty for automatic. */
export function ColumnWidthField({ spec, index }: ColumnWidthFieldProps): JSX.Element {
  const { apply } = useEditor();
  const column = spec.columns[index];
  const ref = formatRef({ kind: 'column', field: column.key });
  const pixels = pixelsOf(column.width);
  const notInPixels = column.width !== undefined && pixels === null;
  const help = notInPixels ? `Set as ${column.width}.` : 'Leave empty for automatic.';

  return (
    <Field label="Width" help={help}>
      <NumberField
        label="Width"
        unit="px"
        value={pixels}
        onChange={(width) =>
          apply({ name: 'tableColumn.setWidth', input: { ref, columnIndex: index, width } })
        }
      />
    </Field>
  );
}
