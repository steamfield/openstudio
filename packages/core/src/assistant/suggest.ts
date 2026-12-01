import type { JsonSchema } from './json-schema';

/**
 * The `suggest_text` assistant tool: proposes one to three candidate options
 * for reader-facing chart copy without changing the chart.
 */

/** Validated input to `suggest_text`, holding 1 to 3 candidate options. */
export interface SuggestInput {
  field: 'title' | 'description' | 'note' | 'alt';
  options: string[];
}

/** Tool descriptor for `suggest_text` sent to the model. */
export const SUGGEST_TOOL: {
  name: 'suggest_text';
  description: string;
  input: JsonSchema;
} = {
  name: 'suggest_text',
  description:
    'Suggest one to three candidate text options for the chart title, description, note or alt text without modifying the chart.',
  input: { type: 'object' },
};

/**
 * Validates raw model input for `suggest_text`.
 * @throws {OperationInputError} Naming the invalid field when `field` is unknown or `options` is not 1 to 3 strings.
 */
export function parseSuggestInput(_input: unknown): SuggestInput {
  throw new Error('not implemented');
}
