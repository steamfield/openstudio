/** Describes output locale and the visualization's light, dark and reader-device modes. */
import { DARK_MODES } from '../../theme/dark-mode';
import { LOCALE_NAMES } from '../../theme/locales';
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for exposed theme operations. */
export const themeToolSpecs: ToolSpecs = {
  'theme.setLocale': {
    description: `Set the output locale for number and date formatting, or use null to restore the theme’s locale. Available locales: ${Object.keys(LOCALE_NAMES).join(', ')}; other tags are refused.`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { locale: { type: ['string', 'null'] } },
      required: ['locale'],
    },
    examples: {
      accepted: [{ locale: 'de-DE' }, { locale: null }],
      rejected: [{ locale: 42 }, { locale: {} }],
    },
  },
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
