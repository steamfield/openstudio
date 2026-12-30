/** Defines the `start_candidate` tool that opens one chart candidate in a candidates-mode reply. */
import { readString } from '../operations/define';
import { OperationInputError } from '../operations/types';
import { type JsonSchema, NOT_BLANK } from './json-schema';

/** Validated input to `start_candidate`: the candidate's short title and caption. */
export interface CandidateInput {
  title: string;
  caption: string;
}

const LIMITS = { title: 80, caption: 60 } as const;

/** Tool descriptor for opening a candidate; the operation calls after it build that candidate. */
export const CANDIDATE_TOOL: { name: 'start_candidate'; description: string; input: JsonSchema } = {
  name: 'start_candidate',
  description:
    'Start a new chart candidate, at most three per request. The chart operation calls after it build this candidate, starting from the chart as it was when the request was sent. Every stated figure must match chart data or a computation from this reply.',
  input: {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        minLength: 1,
        maxLength: LIMITS.title,
        pattern: NOT_BLANK,
        description: 'A short name for the candidate, such as "Revenue by company".',
      },
      caption: {
        type: 'string',
        minLength: 1,
        maxLength: LIMITS.caption,
        pattern: NOT_BLANK,
        description: 'A few words on what this candidate shows best.',
      },
    },
    required: ['title', 'caption'],
  },
};

function readLimitedText(input: unknown, field: keyof typeof LIMITS): string {
  const text = readString(input, field);
  if (text.length && !text.trim().length)
    throw new OperationInputError(`“${field}” must contain more than spaces.`);
  if (!text.length || text.length > LIMITS[field])
    throw new OperationInputError(
      `“${field}” must be 1 to ${LIMITS[field]} characters; it has ${text.length}.`,
    );
  return text;
}

/**
 * Validates candidate input; the reply loop checks its figures against the chart's data.
 * @throws {OperationInputError} Naming the field when the title is not 1 to 80 characters or the caption not 1 to 60.
 */
export function parseCandidateInput(input: unknown): CandidateInput {
  return { title: readLimitedText(input, 'title'), caption: readLimitedText(input, 'caption') };
}
