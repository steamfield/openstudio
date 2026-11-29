/** The column's alignment: automatic, left, center or right. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/** Props for {@link ColumnAlignField}. */
export interface ColumnAlignFieldProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
}

/** The column's alignment: automatic, left, center or right. */
export function ColumnAlignField({ spec, index }: ColumnAlignFieldProps): JSX.Element | null {
  void spec;
  void index;
  return null;
}
