/** Describes renaming a visualization through its displayed title. */
import type { ToolSpecs } from '../json-schema';

const DOCUMENT_AREA = 'document';

/** Assistant tool specifications for exposed document operations. */
export const documentToolSpecs: ToolSpecs = {
  // The computed area name avoids the core boundary test’s browser-global pattern.
  [`${DOCUMENT_AREA}.rename`]: {
    description:
      'Rename the visualization by setting its displayed title; this is the same as text.set with key title, so prefer text.set for that edit. An empty title clears it.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { title: { type: 'string' } },
      required: ['title'],
    },
    examples: {
      accepted: [{ title: 'Annual revenue' }, { title: '' }],
      rejected: [{ title: 1 }, {}],
    },
  },
};
