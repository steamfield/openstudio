import type { DataRow } from '@opendata-ai/openchart-core';
import { type ChartRef, isChartRef, parseRef } from '../chart-ref';
import { MAX_IMPORT_ROWS } from '../document';
import { isPlainObject, isPlainObjectList, isStringList } from '../project-format/fields';
import { type OperationDef, OperationInputError, type OperationName } from './types';

/**
 * Defining operations: `defineOperation`, and the input readers every `parse`
 * shares. Each reader throws `OperationInputError` naming the field by its
 * full path, such as “summary.field”. An object is a plain object, as in a
 * saved project: never an array, a class instance or null.
 */

/**
 * Where a reader looks in an operation's input: a top-level field name, or the
 * names leading to a nested field (`['summary', 'field']`). An empty list is
 * the input itself.
 */
export type FieldPath = string | readonly string[];

/** `definition`, keeping its literal name and call input type, ready for an area module's list. */
export function defineOperation<const N extends OperationName, I, W>(
  definition: OperationDef<I, N, W> & { callInput: W | undefined },
): OperationDef<I, N, W> {
  return definition;
}

/**
 * Declares the shape of `call.input` for an operation, as `callInput: callInput<{ axis: 'x' }>()`.
 * It exists only for the compiler and returns nothing at run time.
 */
export function callInput<W>(): W | undefined {
  return undefined;
}

function pathOf(field: FieldPath): readonly string[] {
  return typeof field === 'string' ? [field] : field;
}

/** The path as messages write it: “summary.field”, or “input” for the input itself. @throws Never. */
export function nameOf(field: FieldPath): string {
  const path = pathOf(field);
  return path.length ? path.join('.') : 'input';
}

function fieldValue(input: unknown, field: FieldPath): unknown {
  let value = input;
  for (const name of pathOf(field)) {
    if (!isPlainObject(value) || !Object.hasOwn(value, name)) return undefined;
    value = value[name];
  }
  return value;
}

/**
 * The string at `field`.
 * @throws {OperationInputError} Naming `field` when the input is not an object or the value is not a string.
 */
export function readString(input: unknown, field: FieldPath): string {
  const value = fieldValue(input, field);
  if (typeof value === 'string') return value;
  throw new OperationInputError(`“${nameOf(field)}” must be text.`);
}

/** How much of a received value a refusal echoes. */
const RECEIVED_LENGTH = 40;

/**
 * A received value as a refusal echoes it, cut to 40 characters: JSON for text and objects, which
 * never calls an object's own string conversion, and `String` for the rest.
 */
function receivedValue(value: unknown): string {
  const text =
    value !== null && (typeof value === 'object' || typeof value === 'string')
      ? JSON.stringify(value)
      : String(value);
  return text.length > RECEIVED_LENGTH ? `${text.slice(0, RECEIVED_LENGTH)}…` : text;
}

/**
 * The value at `field` when it is one of `values`.
 * @throws {OperationInputError} Naming `field` and the allowed values otherwise, with the value
 * received ("; received "x".") or saying it is missing, as `data.ts`'s period refusals do.
 */
export function readOneOf<const T extends string>(
  input: unknown,
  field: FieldPath,
  values: readonly T[],
): T {
  const value = fieldValue(input, field);
  const choice = values.find((allowed) => allowed === value);
  if (choice !== undefined) return choice;
  const allowed = `must be one of ${values.join(', ')}`;
  throw new OperationInputError(
    value === undefined
      ? `“${nameOf(field)}” is missing. It ${allowed}.`
      : `“${nameOf(field)}” ${allowed}; received ${receivedValue(value)}.`,
  );
}

/**
 * The boolean at `field`.
 * @throws {OperationInputError} Naming `field` when the value is not a boolean.
 */
export function readBoolean(input: unknown, field: FieldPath): boolean {
  const value = fieldValue(input, field);
  if (typeof value === 'boolean') return value;
  throw new OperationInputError(`“${nameOf(field)}” must be true or false.`);
}

/**
 * The finite number at `field`.
 * @throws {OperationInputError} Naming `field` when the value is not a finite number.
 */
export function readNumber(input: unknown, field: FieldPath): number {
  const value = fieldValue(input, field);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new OperationInputError(`“${nameOf(field)}” must be a finite number.`);
}

/**
 * The plain object at `field`, or the input itself for an empty path.
 * @throws {OperationInputError} Naming `field` when the value is not a plain object.
 */
export function readObject(input: unknown, field: FieldPath): Record<string, unknown> {
  const value = fieldValue(input, field);
  if (isPlainObject(value)) return value;
  throw new OperationInputError(`“${nameOf(field)}” must be an object.`);
}

/**
 * The list of column names at `field`, copied.
 * @throws {OperationInputError} Naming `field` when the value is not a list of text.
 */
export function readColumnNames(input: unknown, field: FieldPath): string[] {
  const value = fieldValue(input, field);
  if (isStringList(value)) return [...value];
  throw new OperationInputError(`“${nameOf(field)}” must be a list of column names.`);
}

/**
 * The row objects at `field`, within Studio's row limit.
 * @throws {OperationInputError} Naming `field` when the value is not a list of row objects or is over the limit.
 */
export function readRows(input: unknown, field: FieldPath): DataRow[] {
  const value = fieldValue(input, field);
  if (!isPlainObjectList(value))
    throw new OperationInputError(`“${nameOf(field)}” must be a list of row objects.`);
  if (value.length > MAX_IMPORT_ROWS)
    throw new OperationInputError(
      `“${nameOf(field)}” exceeds the limit. Studio accepts up to 20,000 rows.`,
    );
  return value;
}

/**
 * `reader`'s value for `field`, or undefined when the field is absent or undefined.
 * @throws {OperationInputError} From `reader` when the field holds a value it refuses.
 */
export function readOptional<T>(
  input: unknown,
  field: FieldPath,
  reader: (input: unknown, field: FieldPath) => T,
): T | undefined {
  return fieldValue(input, field) === undefined ? undefined : reader(input, field);
}

/** A chart reference as a control passes it in `call.input`: the object or its string form. */
export type RefInput = ChartRef | string;

/**
 * The chart reference at `field`, given as a `ChartRef` or its string form.
 * @throws {OperationInputError} Naming `field` when the value is not a reference.
 */
export function readRef(input: unknown, field: FieldPath): ChartRef {
  const value = fieldValue(input, field);
  const message = `“${nameOf(field)}” must name a chart reference, such as “chrome:title”.`;
  if (typeof value === 'string') {
    try {
      return parseRef(value);
    } catch (cause) {
      throw new OperationInputError(message, { cause });
    }
  }
  if (isChartRef(value)) return value;
  throw new OperationInputError(message);
}

/** Reads a copied list of strings. @throws OperationInputError When a member is not text. */
export function readStringList(input: unknown, field: FieldPath): string[] {
  const value = fieldValue(input, field);
  if (isStringList(value)) return [...value];
  throw new OperationInputError(`“${nameOf(field)}” must be a list of text.`);
}
/** Reads a nullable field. @throws OperationInputError From the reader for a non-null value. */
export function readNullable<T>(
  input: unknown,
  field: FieldPath,
  reader: (input: unknown, field: FieldPath) => T,
): T | null {
  return fieldValue(input, field) === null ? null : reader(input, field);
}
