/** Reads transform fields while naming their full input paths. */
import { isPlainObject } from '../project-format/fields';

/** Reads a value at its named path.
 * @throws SyntaxError When the value is invalid.
 */
export function at<T>(
  value: unknown,
  path: string,
  reader: (input: unknown, field: string) => T,
): T {
  return reader({ [path]: value }, path);
}

/** Reads one of the allowed values at its named path.
 * @throws SyntaxError When the value is invalid.
 */
export function choice<const T extends string>(
  value: unknown,
  path: string,
  values: readonly T[],
): T {
  const selected = values.find((allowed) => allowed === value);
  if (selected !== undefined) return selected;
  throw new SyntaxError(`“${path}” must be one of ${values.join(', ')}.`);
}

/** Reads an array at its named path.
 * @throws SyntaxError When the value is invalid.
 */
export function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new SyntaxError(`“${path}” must be an array.`);
  return value;
}

/** Reads column names at their named paths.
 * @throws SyntaxError When the value is invalid.
 */
export function names(value: unknown, path: string): string[] {
  return list(value, path).map((name, index) => text(name, `${path}[${index}]`));
}

/** Reads a pair of column names at its named path.
 * @throws SyntaxError When the value is invalid.
 */
export function pair(value: unknown, path: string): [string, string] {
  const fields = names(value, path);
  if (fields.length !== 2) throw new SyntaxError(`“${path}” must contain two column names.`);
  return [fields[0], fields[1]];
}

/** Reads a value at its named path when present.
 * @throws SyntaxError When the value is invalid.
 */
export function optional<T>(
  value: unknown,
  path: string,
  reader: (value: unknown, path: string) => T,
): T | undefined {
  return value === undefined ? undefined : reader(value, path);
}

/** Reads a number at its named path.
 * @throws SyntaxError When the value is invalid.
 */
export function number(value: unknown, path: string): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new SyntaxError(`“${path}” must be a finite number.`);
}

/** Reads a string at its named path.
 * @throws SyntaxError When the value is invalid.
 */
export function text(value: unknown, path: string): string {
  if (typeof value === 'string') return value;
  throw new SyntaxError(`“${path}” must be text.`);
}

/** Reads a plain object at its named path.
 * @throws SyntaxError when the value is not a plain object.
 */
export function readObject(input: unknown, path: string): Record<string, unknown> {
  const value = isPlainObject(input) ? input[path] : undefined;
  if (isPlainObject(value)) return value;
  throw new SyntaxError(`“${path}” must be an object.`);
}

/** Reads a boolean at its named path.
 * @throws SyntaxError when the value is not a boolean.
 */
export function readBoolean(input: unknown, path: string): boolean {
  const value = isPlainObject(input) ? input[path] : undefined;
  if (typeof value === 'boolean') return value;
  throw new SyntaxError(`“${path}” must be true or false.`);
}
