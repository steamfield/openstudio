/** Defines reader-facing text suggestions without changing the project. */
import { readOneOf, readStringList } from '../operations/define';
import { OperationInputError } from '../operations/types';
import { type JsonSchema, NOT_BLANK } from './json-schema';

/** Validated input to `suggest_text`, holding one to three candidate options. */
export interface SuggestInput {
  field: 'title' | 'description' | 'note' | 'alt';
  options: string[];
}

const FIELDS = ['title', 'description', 'note', 'alt'] as const;
const MAX_OPTIONS = 3;

/** Tool descriptor for suggestions, whose figures the reply loop checks before showing them. */
export const SUGGEST_TOOL: { name: 'suggest_text'; description: string; input: JsonSchema } = {
  name: 'suggest_text',
  description:
    'Suggest one to three options for the chart title, description, note or alt text without editing the chart. Every stated figure must match chart data or a computation from this reply.',
  input: {
    type: 'object',
    properties: {
      field: { type: 'string', enum: FIELDS },
      options: {
        type: 'array',
        items: { type: 'string', minLength: 1, pattern: NOT_BLANK },
        minItems: 1,
        maxItems: MAX_OPTIONS,
      },
    },
    required: ['field', 'options'],
  },
};

/**
 * Validates text suggestion input; figure checks run in the reply loop with its data sources.
 * @throws {OperationInputError} When the field is unknown or options is not one to three strings.
 */
export function parseSuggestInput(input: unknown): SuggestInput {
  const field = readOneOf(input, 'field', FIELDS);
  const options = readStringList(input, 'options');
  if (options.length < 1 || options.length > MAX_OPTIONS)
    throw new OperationInputError('“options” must contain one to three strings.');
  for (const [index, option] of options.entries()) {
    if (!option.trim())
      throw new OperationInputError(`“options[${index}]” must contain more than spaces.`);
  }
  return { field, options };
}
