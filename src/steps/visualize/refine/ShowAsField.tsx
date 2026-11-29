/** "Show as": how the column's cells are drawn, with options its data cannot support disabled. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/** Props for {@link ShowAsField}. */
export interface ShowAsFieldProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
}

/** "Show as": how the column's cells are drawn, with options its data cannot support disabled. */
export function ShowAsField({ spec, index }: ShowAsFieldProps): JSX.Element | null {
  void spec;
  void index;
  return null;
}
