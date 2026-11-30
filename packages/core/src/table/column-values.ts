/** What a table column's values are: their type, how many differ, and which cell graphics they can feed. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { type FieldType, fieldType } from '../document';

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
  /**
   * Every present value other than `''` is an array of at least two finite numbers, and there is
   * at least one such value.
   */
  numberLists: boolean;
  /**
   * Every present value other than `''` is text starting `https://`, `http://` or `data:image/`,
   * and there is at least one such value.
   */
  imageLinks: boolean;
  /**
   * Every present value other than `''` is exactly two ASCII letters, either case, and there is
   * at least one such value.
   */
  countryCodes: boolean;
}

/** The fewest numbers a sparkline can draw a line through. */
const MIN_SPARKLINE_POINTS = 2;
const IMAGE_LINK_PREFIXES = ['https://', 'http://', 'data:image/'];
const COUNTRY_CODE = /^[A-Za-z]{2}$/;

function isPresent(value: unknown): boolean {
  return value !== null && value !== undefined;
}

function isScalar(value: unknown): boolean {
  return typeof value !== 'object' || value === null;
}

function isNumberList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length >= MIN_SPARKLINE_POINTS &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}

function isImageLink(value: unknown): boolean {
  return (
    typeof value === 'string' && IMAGE_LINK_PREFIXES.some((prefix) => value.startsWith(prefix))
  );
}

function isCountryCode(value: unknown): boolean {
  return typeof value === 'string' && COUNTRY_CODE.test(value);
}

/** True when `graphicValues` is not empty and every one passes `test`. */
function allFeed(graphicValues: unknown[], test: (value: unknown) => boolean): boolean {
  return graphicValues.length > 0 && graphicValues.every(test);
}

/** Summarizes the values of `field` in `spec.data`, honoring the types in `spec.fields`. */
export function columnValues(spec: TableSpec, field: string): ColumnValues {
  const present = spec.data.map((row) => row[field]).filter(isPresent);
  // The engine draws no sparkline, image or flag for '', so it neither helps nor blocks those.
  const graphicValues = present.filter((value) => value !== '');
  return {
    type: fieldType(spec.data, field, spec.fields),
    presentCount: present.length,
    distinct: new Set(present.map(String)).size,
    scalars: present.every(isScalar),
    numberLists: allFeed(graphicValues, isNumberList),
    imageLinks: allFeed(graphicValues, isImageLink),
    countryCodes: allFeed(graphicValues, isCountryCode),
  };
}
