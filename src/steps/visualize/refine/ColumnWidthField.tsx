/** The column's width in pixels, empty for automatic. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/** Props for {@link ColumnWidthField}. */
export interface ColumnWidthFieldProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
}

/** The column's width in pixels, empty for automatic. */
export function ColumnWidthField({ spec, index }: ColumnWidthFieldProps): JSX.Element | null {
  void spec;
  void index;
  return null;
}
