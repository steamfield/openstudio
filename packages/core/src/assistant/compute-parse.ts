/** Parses model computations into safe OpenChart transforms with complete field paths. */
import {
  type FieldPath,
  readNumber,
  readObject,
  readOneOf,
  readString,
} from '../operations/define';
import { OperationInputError } from '../operations/types';
import { parseTransform, TRANSFORM_KEYS } from '../recipe/transform-parse';
import type { ComputeInput } from './compute';

function at<T>(value: unknown, path: string, reader: (input: unknown, field: FieldPath) => T): T {
  return reader({ [path]: value }, path);
}

function choice<const T extends string>(value: unknown, path: string, values: readonly T[]): T {
  return readOneOf({ [path]: value }, path, values);
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new OperationInputError(`“${path}” must be an array.`);
  return value;
}

function names(value: unknown, path: string): string[] {
  return list(value, path).map((name, index) => at(name, `${path}[${index}]`, readString));
}

function optional<T>(
  value: unknown,
  path: string,
  reader: (value: unknown, path: string) => T,
): T | undefined {
  return value === undefined ? undefined : reader(value, path);
}

function number(value: unknown, path: string): number {
  return at(value, path, readNumber);
}

function text(value: unknown, path: string): string {
  return at(value, path, readString);
}

/** Parses a computation without needing the project. @throws {OperationInputError} Naming the full invalid field path. */
export function parseComputeInput(value: unknown): ComputeInput {
  const input = at(value, 'input', readObject);
  const table =
    input.table === undefined ? undefined : choice(input.table, 'table', ['rows', 'points']);
  const transforms = list(input.transforms, 'transforms').map((step, i) =>
    parseTransform(step, `transforms[${i}]`, TRANSFORM_KEYS),
  );
  const columns = optional(input.columns, 'columns', names);
  if (columns && new Set(columns).size !== columns.length)
    throw new OperationInputError('“columns” must not contain duplicates.');
  const limit = optional(input.limit, 'limit', number);
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1))
    throw new OperationInputError('“limit” must be a positive integer.');
  const order =
    input.sort === undefined
      ? undefined
      : list(input.sort, 'sort').map((item, i) => {
          const key = at(item, `sort[${i}]`, readObject);
          return {
            field: text(key.field, `sort[${i}].field`),
            order: choice(key.order, `sort[${i}].order`, ['ascending', 'descending']),
          };
        });
  return {
    ...(table === undefined ? {} : { table }),
    transforms,
    ...(columns === undefined ? {} : { columns }),
    ...(limit === undefined ? {} : { limit }),
    ...(order === undefined ? {} : { sort: order }),
  };
}
