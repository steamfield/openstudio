/** Describes the visualization's light, dark and reader-device modes. */
import { DARK_MODES } from '../../theme/dark-mode';
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for exposed theme operations. */
export const themeToolSpecs: ToolSpecs = {
  'theme.setDarkMode': {
    description:
      'Set the visualization to light (off), dark (force), or the reader’s device preference (auto).',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { mode: { type: 'string', enum: DARK_MODES } },
      required: ['mode'],
    },
    examples: { accepted: [{ mode: 'auto' }, { mode: 'force' }], rejected: [{ mode: false }, {}] },
  },
};
