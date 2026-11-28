import type { ChartRef } from '../chart-ref';
import type { OperationDef } from './types';

/**
 * Defining operations: `defineOperation`, and the input readers every `parse`
 * shares. Each reader throws `OperationInputError` naming the field.
 */

/** `definition`, typed by its input, ready for an area module's list. */
export function defineOperation<I>(_definition: OperationDef<I>): OperationDef<I> {
  throw new Error('not implemented');
}

/**
 * The string at `input[field]`.
 * @throws {OperationInputError} Naming `field` when the input is not an object or the value is not a string.
 */
export function readString(_input: unknown, _field: string): string {
  throw new Error('not implemented');
}

/**
 * The value at `input[field]` when it is one of `values`.
 * @throws {OperationInputError} Naming `field` and the allowed values otherwise.
 */
export function readOneOf<const T extends string>(
  _input: unknown,
  _field: string,
  _values: readonly T[],
): T {
  throw new Error('not implemented');
}

/**
 * The boolean at `input[field]`.
 * @throws {OperationInputError} Naming `field` when the value is not a boolean.
 */
export function readBoolean(_input: unknown, _field: string): boolean {
  throw new Error('not implemented');
}

/**
 * The finite number at `input[field]`.
 * @throws {OperationInputError} Naming `field` when the value is not a finite number.
 */
export function readNumber(_input: unknown, _field: string): number {
  throw new Error('not implemented');
}

/**
 * The chart reference at `input[field]`, given as a `ChartRef` or its string form.
 * @throws {OperationInputError} Naming `field` when the value is not a reference.
 */
export function readRef(_input: unknown, _field: string): ChartRef {
  throw new Error('not implemented');
}
