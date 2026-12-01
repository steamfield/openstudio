/** Visible locale names shared by Layout and operation labels. */
import type { SupportedLocale } from '@opendata-ai/openchart-core';

/** Author-facing names for every OpenChart output locale. */
export const LOCALE_NAMES = {
  'en-US': 'English (United States)',
  'en-GB': 'English (United Kingdom)',
  'de-DE': 'German (Germany)',
  'fr-FR': 'French (France)',
  'es-ES': 'Spanish (Spain)',
  'pt-BR': 'Portuguese (Brazil)',
  'pt-PT': 'Portuguese (Portugal)',
  'it-IT': 'Italian (Italy)',
  'nl-NL': 'Dutch (Netherlands)',
} satisfies Record<SupportedLocale, string>;
