/** Parses the authored list of tooltip columns. */
import { callInput, defineOperation, readObject, readOptional, readString } from './define';
import { type AnyOperationDef, OperationInputError } from './types';

function readFields(input: unknown) {
  const object = readObject(input, []);
  if (!Array.isArray(object.fields))
    throw new OperationInputError('“fields” must be a list of columns.');
  return object.fields.map((field: unknown) => {
    readObject(field, []);
    const title = readOptional(field, 'title', readString);
    const format = readOptional(field, 'format', readString);
    return {
      field: readString(field, 'field'),
      ...(title !== undefined ? { title } : {}),
      ...(format !== undefined ? { format } : {}),
    };
  });
}
/** Tooltip operations. @throws Through each operation's parse and run. */
export const tooltipOperations = [
  defineOperation({
    name: 'tooltip.set',
    callInput: callInput<{ fields: { field: string; title?: string; format?: string }[] }>(),
    parse: (input) => ({ fields: readFields(input) }),
    label: () => {
      throw new Error('not implemented');
    },
    run: () => {
      throw new Error('not implemented');
    },
  }),
] as const satisfies readonly AnyOperationDef[];
