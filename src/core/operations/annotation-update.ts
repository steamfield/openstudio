/** Parses changes to one stable annotation reference. */
import { readAnnotationRef } from './annotation-input';
import {
  callInput,
  defineOperation,
  type RefInput,
  readBoolean,
  readObject,
  readOneOf,
  readOptional,
  readString,
} from './define';
import { type AnyOperationDef, OperationInputError } from './types';

const STRING_CHANGES = ['text', 'label', 'x', 'y', 'x1', 'x2', 'y1', 'y2'] as const;
/** The fields a note editor may change. @throws Never. */
interface AnnotationChanges {
  text?: string;
  label?: string;
  x?: string;
  y?: string;
  x1?: string;
  x2?: string;
  y1?: string;
  y2?: string;
  connector?: boolean;
  phone?: 'show' | 'notes';
}
function readChanges(input: unknown): AnnotationChanges {
  readObject(input, 'changes');
  const changes: AnnotationChanges = {};
  for (const key of STRING_CHANGES) {
    const value = readOptional(input, ['changes', key], readString);
    if (value !== undefined) changes[key] = value;
  }
  const connector = readOptional(input, ['changes', 'connector'], readBoolean);
  if (connector !== undefined) changes.connector = connector;
  const phone = readOptional(input, ['changes', 'phone'], (value, field) =>
    readOneOf(value, field, ['show', 'notes']),
  );
  if (phone !== undefined) changes.phone = phone;
  if (!Object.keys(changes).length)
    throw new OperationInputError('“changes” must name at least one field to change.');
  return changes;
}
/** Operations for note settings. @throws Through each operation's parse and run. */
export const annotationUpdateOperations = [
  defineOperation({
    name: 'annotation.update',
    callInput: callInput<{ ref: RefInput; changes: AnnotationChanges }>(),
    parse: (input) => ({ ref: readAnnotationRef(input), changes: readChanges(input) }),
    label: () => {
      throw new Error('not implemented');
    },
    run: () => {
      throw new Error('not implemented');
    },
  }),
] as const satisfies readonly AnyOperationDef[];
