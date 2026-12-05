/** Reads transform fields while naming their full input paths. */
import { type FieldPath, readNumber, readOneOf, readString } from '../operations/define';
import { OperationInputError } from '../operations/types';

/** Reads a value at its named path.
 * @throws {OperationInputError} When the value is invalid.
 */
export function at<T>(
  value: unknown,
  path: string,
  reader: (input: unknown, field: FieldPath) => T,
): T {
  return reader({ [path]: value }, path);
}

/** Reads one of the allowed values at its named path.
 * @throws {OperationInputError} When the value is invalid.
 */
export function choice<const T extends string>(
  value: unknown,
  path: string,
  values: readonly T[],
): T {
  return readOneOf({ [path]: value }, path, values);
}

/** Reads an array at its named path.
 * @throws {OperationInputError} When the value is invalid.
 */
export function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new OperationInputError(`“${path}” must be an array.`);
  return value;
}

/** Reads column names at their named paths.
 * @throws {OperationInputError} When the value is invalid.
 */
export function names(value: unknown, path: string): string[] {
  return list(value, path).map((name, index) => at(name, `${path}[${index}]`, readString));
}

/** Reads a pair of column names at its named path.
 * @throws {OperationInputError} When the value is invalid.
 */
export function pair(value: unknown, path: string): [string, string] {
  const fields = names(value, path);
  if (fields.length !== 2)
    throw new OperationInputError(`“${path}” must contain two column names.`);
  return [fields[0], fields[1]];
}

/** Reads a value at its named path when present.
 * @throws {OperationInputError} When the value is invalid.
 */
export function optional<T>(
  value: unknown,
  path: string,
  reader: (value: unknown, path: string) => T,
): T | undefined {
  return value === undefined ? undefined : reader(value, path);
}

/** Reads a number at its named path.
 * @throws {OperationInputError} When the value is invalid.
 */
export function number(value: unknown, path: string): number {
  return at(value, path, readNumber);
}

/** Reads a string at its named path.
 * @throws {OperationInputError} When the value is invalid.
 */
export function text(value: unknown, path: string): string {
  return at(value, path, readString);
}
