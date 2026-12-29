/** Defines the comparison tool and checks model arguments before reading the chart. */
import {
  readBoolean,
  readObject,
  readOneOf,
  readOptional,
  readString,
} from '../../operations/define';
import { OperationInputError } from '../../operations/types';
import type { CompareInput } from '../compare';
import type { JsonSchema } from '../json-schema';

const measures = ['absolute', 'percent'] as const;
const rankings = ['largestGain', 'largestDecline', 'all'] as const;
const text = { type: 'string', minLength: 1 } as const;
const properties = {
  shape: { type: 'string', enum: ['wide', 'long'] },
  label: text,
  start: text,
  end: text,
  time: text,
  value: text,
  measure: { type: 'string', enum: measures },
  ranking: { type: 'string', enum: rankings },
  forEdit: {
    type: 'boolean',
    description: 'True only if the author also requests an edit using the comparison.',
  },
} as const;

/** Offered in ordinary chat, independent of row sharing. */
export const COMPARE_TOOL = {
  name: 'compare_values',
  description:
    'Use for changes, rankings and follow-ups. Call alone before writing text. Studio answers directly unless forEdit is true. Wide: start and end are number columns. Long: supply time and value columns and two time values as strings. Label names the grouping column.',
  input: {
    type: 'object',
    properties,
    required: ['shape', 'label', 'start', 'end', 'measure', 'ranking'],
    additionalProperties: false,
  } satisfies JsonSchema,
};

/**
 * Separates the requested calculation from whether the author wants to use it in an edit.
 * @throws {OperationInputError} When an argument is malformed or unexpected.
 */
export function parseComparison(input: unknown): { fields: CompareInput; forEdit: boolean } {
  const shape = readOneOf(input, 'shape', ['wide', 'long']);
  for (const field of Object.keys(readObject(input, [])))
    if (
      !Object.hasOwn(properties, field) ||
      (shape === 'wide' && (field === 'time' || field === 'value'))
    )
      throw new OperationInputError(`Unexpected comparison field “${field}”.`);
  const name = (field: string) => {
    const value = readString(input, field);
    if (!value.trim()) throw new OperationInputError(`“${field}” must not be empty.`);
    return value;
  };
  const common = {
    label: name('label'),
    start: name('start'),
    end: name('end'),
    measure: readOneOf(input, 'measure', measures),
    ranking: readOneOf(input, 'ranking', rankings),
  };
  const fields: CompareInput =
    shape === 'wide'
      ? { ...common, shape }
      : { ...common, shape, time: name('time'), value: name('value') };
  return { fields, forEdit: readOptional(input, 'forEdit', readBoolean) ?? false };
}
