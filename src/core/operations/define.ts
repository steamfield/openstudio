import { type ChartRef, parseRef } from '../chart-ref';
import { type OperationDef, OperationInputError } from './types';

/**
 * Defining operations: `defineOperation`, and the input readers every `parse`
 * shares. Each reader throws `OperationInputError` naming the field.
 */

/** `definition`, typed by its input, ready for an area module's list. */
export function defineOperation<I>(definition: OperationDef<I>): OperationDef<I> {
  return definition;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function fieldValue(input: unknown, field: string): unknown {
  return isRecord(input) && Object.hasOwn(input, field) ? input[field] : undefined;
}

/**
 * The string at `input[field]`.
 * @throws {OperationInputError} Naming `field` when the input is not an object or the value is not a string.
 */
export function readString(input: unknown, field: string): string {
  const value = fieldValue(input, field);
  if (typeof value === 'string') return value;
  throw new OperationInputError(`“${field}” must be text.`);
}

/**
 * The value at `input[field]` when it is one of `values`.
 * @throws {OperationInputError} Naming `field` and the allowed values otherwise.
 */
export function readOneOf<const T extends string>(
  input: unknown,
  field: string,
  values: readonly T[],
): T {
  const value = fieldValue(input, field);
  const choice = values.find((allowed) => allowed === value);
  if (choice !== undefined) return choice;
  throw new OperationInputError(`“${field}” must be one of ${values.join(', ')}.`);
}

/**
 * The boolean at `input[field]`.
 * @throws {OperationInputError} Naming `field` when the value is not a boolean.
 */
export function readBoolean(input: unknown, field: string): boolean {
  const value = fieldValue(input, field);
  if (typeof value === 'boolean') return value;
  throw new OperationInputError(`“${field}” must be true or false.`);
}

/**
 * The finite number at `input[field]`.
 * @throws {OperationInputError} Naming `field` when the value is not a finite number.
 */
export function readNumber(input: unknown, field: string): number {
  const value = fieldValue(input, field);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new OperationInputError(`“${field}” must be a finite number.`);
}

function isChartRef(value: unknown): value is ChartRef {
  switch (fieldValue(value, 'kind')) {
    case 'chrome':
      return ['title', 'subtitle', 'source', 'byline', 'footer'].some(
        (key) => key === fieldValue(value, 'key'),
      );
    case 'axis': {
      const axis = fieldValue(value, 'axis');
      return axis === 'x' || axis === 'y';
    }
    case 'series':
      return typeof fieldValue(value, 'name') === 'string';
    case 'annotation':
      return typeof fieldValue(value, 'id') === 'string';
    case 'legend':
      return true;
    case 'column':
      return typeof fieldValue(value, 'field') === 'string';
    case 'observation': {
      const series = fieldValue(value, 'series');
      return (
        typeof fieldValue(value, 'id') === 'string' &&
        (series === undefined || typeof series === 'string')
      );
    }
    default:
      return false;
  }
}

/**
 * The chart reference at `input[field]`, given as a `ChartRef` or its string form.
 * @throws {OperationInputError} Naming `field` when the value is not a reference.
 */
export function readRef(input: unknown, field: string): ChartRef {
  const value = fieldValue(input, field);
  const message = `“${field}” must name a chart reference, such as “chrome:title”.`;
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
