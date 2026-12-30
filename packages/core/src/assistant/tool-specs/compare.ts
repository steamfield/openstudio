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
  label: {
    ...text,
    description:
      'Required for wide data. For one long series omit this field entirely. Never send null or blank text.',
  },
  start: text,
  end: text,
  time: text,
  value: text,
  measure: { type: 'string', enum: measures },
  ranking: {
    type: 'string',
    enum: rankings,
    description:
      'Use largestGain or largestDecline when the author asks which changed most, including ties. Use all only when they ask for every change.',
  },
  forEdit: {
    type: 'boolean',
    description: 'True only if the author also requests an edit using the comparison.',
  },
} as const;

/** Offered in ordinary chat, independent of row sharing. */
export const COMPARE_TOOL = {
  name: 'compare_values',
  description:
    'Use only when the author asks for a change between two periods or columns, a ranking of changes or a follow-up to one. Call alone before writing text. Studio’s table then replaces your answer and ends the reply unless forEdit is true, so don’t use it to describe a chart or look up one value. Wide: start and end are number columns. Long: supply time and value columns and two time values as strings. Label names the grouping column. Omit it only for a single long series.',
  input: {
    type: 'object',
    properties,
    required: ['shape', 'start', 'end', 'measure', 'ranking'],
    additionalProperties: false,
  } satisfies JsonSchema,
};

/**
 * Separates the requested calculation from whether the author wants to use it in an edit.
 * @throws {OperationInputError} When an argument is malformed or unexpected.
 */
export function parseComparison(input: unknown): { fields: CompareInput; forEdit: boolean } {
  const shape = readOneOf(input, 'shape', ['wide', 'long']);
  const args = readObject(input, []);
  for (const field of Object.keys(args))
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
    start: name('start'),
    end: name('end'),
    measure: readOneOf(input, 'measure', measures),
    ranking: readOneOf(input, 'ranking', rankings),
  };
  const label = () => {
    if (typeof args.label === 'string' && args.label.trim()) return args.label;
    throw new OperationInputError(
      shape === 'wide'
        ? 'Use a column name for “label” when comparing two columns.'
        : 'Use a column name for “label”. Leave it out for a single series.',
    );
  };
  const fields: CompareInput =
    shape === 'wide'
      ? { ...common, shape, label: label() }
      : {
          ...common,
          shape,
          label: readOptional(input, 'label', label),
          time: name('time'),
          value: name('value'),
        };
  return { fields, forEdit: readOptional(input, 'forEdit', readBoolean) ?? false };
}
