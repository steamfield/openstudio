/** Names the project files the editor and the library hand to the browser. */

import { fileName } from '@openstudio/core/export-options';

// As in backup names, leave room for the extension even with four-byte characters.
const MAX_STEM_LENGTH = 60;

/**
 * The download name for a chart's project file, from its title as the library lists it.
 * A title with no letters or digits falls back to "chart", as image downloads do.
 */
export function projectFileName(title: string): string {
  // `fileName` strips punctuation from an extension, so the two-part one is added here.
  const stem = Array.from(fileName(title, ''))
    .slice(0, MAX_STEM_LENGTH)
    .join('')
    .replace(/-+$/, '');
  return `${stem}.studio.json`;
}
