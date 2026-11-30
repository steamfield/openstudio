/** Summarizes authored chart text for the Annotate section heading. */
import type { ChromeKey } from '@opendata-ai/openchart-core';
import { altTextOf } from '@openstudio/core/operations/alt-text';
import { namesText } from '@openstudio/core/replace-notice';
import type { SupportedSpec } from '@openstudio/core/spec-kind';

/** Summarizes filled text fields in their displayed order. @throws Never. */
export function textSummary(spec: SupportedSpec): string {
  const fields: [ChromeKey, string][] = [
    ['title', 'title'],
    ['subtitle', 'description'],
    ['footer', 'notes'],
    ['source', 'source'],
    ['byline', 'byline'],
  ];
  const names = fields
    .filter(([key]) => {
      const value = spec.chrome?.[key];
      return (typeof value === 'string' ? value : value?.text)?.trim();
    })
    .map(([, name]) => name);
  if (altTextOf(spec).trim()) names.push('alt text');
  if (!names.length) return 'None';
  names[0] = names[0][0].toUpperCase() + names[0].slice(1);
  return names.length > 3
    ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
    : namesText(names);
}
