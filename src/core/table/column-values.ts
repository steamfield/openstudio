/** What a table column's values are: their type, how many differ, and which cell graphics they can feed. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { FieldType } from '../document';

/** A summary of one field's values in a table's data, read by the "Show as" fit rules. */
export interface ColumnValues {
  /** `fieldType(spec.data, field, spec.fields)`. */
  type: FieldType;
  /** Values that are not null or undefined (the empty string counts). */
  presentCount: number;
  /** Distinct present values, compared as `String(value)`; `''` is one value. */
  distinct: number;
  /** No present value is an array or an object. */
  scalars: boolean;
  /** Every present value other than `''` is an array of at least two finite numbers. */
  numberLists: boolean;
  /** Every present value other than `''` is text starting `https://`, `http://` or `data:image/`. */
  imageLinks: boolean;
  /** Every present value other than `''` is exactly two ASCII letters, either case. */
  countryCodes: boolean;
}

/** Summarizes the values of `field` in `spec.data`, honoring the types in `spec.fields`. */
export function columnValues(spec: TableSpec, field: string): ColumnValues {
  void spec;
  void field;
  throw new Error('not implemented');
}
