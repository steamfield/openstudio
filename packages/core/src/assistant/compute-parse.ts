/** Parses model computations into safe OpenChart transforms with complete field paths. */
import { readObject } from '../operations/define';
import { OperationInputError } from '../operations/types';
import { parseTransform, TRANSFORM_KEYS } from '../recipe/transform-parse';
import { at, choice, list, names, number, optional, text } from '../recipe/transform-readers';
import type { ComputeInput } from './compute';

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
