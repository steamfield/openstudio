/** Names the project files the editor and the library hand to the browser. */

import { fileName } from '@openstudio/core/export-options';

/**
 * The download name for a chart's project file, from its title as the library lists it.
 * A title with no letters or digits falls back to "chart", as image downloads do.
 */
export function projectFileName(title: string): string {
  // `fileName` strips punctuation from an extension, so the two-part one is added here.
  return `${fileName(title, '')}.studio.json`;
}
