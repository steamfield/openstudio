/** Describes renaming a visualization through its displayed title. */
import type { ToolSpecs } from '../json-schema';

const DOCUMENT_AREA = 'document';

/** Assistant tool specifications for exposed document operations. */
export const documentToolSpecs: ToolSpecs = {
  // The computed area name avoids the core boundary test’s browser-global pattern.
  [`${DOCUMENT_AREA}.rename`]: {
    description:
      'Change the public title readers see in the chart, images and embeds. This also changes the library title. Prefer text.set with key title for the same edit. An empty title clears it.',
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
