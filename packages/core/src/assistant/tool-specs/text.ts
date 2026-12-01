/** Describes authored chart text, accessible descriptions and source links. */
import { CHROME_KEYS } from '../../chart-ref';
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for text operations. */
export const textToolSpecs: ToolSpecs = {
  'text.set': {
    description:
      'Set the title, subtitle (description), source, byline or footer (notes) text. Empty text clears the selected text.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { key: { type: 'string', enum: CHROME_KEYS }, text: { type: 'string' } },
      required: ['key', 'text'],
    },
    examples: {
      accepted: [
        { key: 'title', text: 'Annual revenue' },
        { key: 'footer', text: '' },
      ],
      rejected: [{ key: 'title', text: 7 }, { text: 'Annual revenue' }],
    },
  },
  'text.setAltText': {
    description:
      'Set the accessible description of the visualization. Empty or whitespace-only text restores automatic alt text.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
    examples: {
      accepted: [{ text: 'Revenue rose each year.' }, { text: '' }],
      rejected: [{ text: null }, {}],
    },
  },
  'text.setSourceLink': {
    description:
      'Link the existing source name to an http:// or https:// URL; adding a link is refused when there is no source name yet. Empty or whitespace-only href removes the link and keeps the source name.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { href: { type: 'string' } },
      required: ['href'],
    },
    examples: {
      accepted: [{ href: 'https://example.org/data' }, { href: '' }],
      rejected: [{ href: 1 }, {}],
    },
  },
};
