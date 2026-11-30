/** Validating a saved spec, upgrading fields OpenChart 9 removed. */

import { migrateSpecV8, type ValidationResult, validateSpec } from '@opendata-ai/openchart-engine';

/** Validate a spec, migrating removed v8 fields when loading older documents. */
export function validateProjectSpec(input: unknown): ValidationResult {
  const result = validateSpec(input);
  if (result.valid || !result.errors.some((error) => error.suggestion?.includes('migrateSpecV8')))
    return result;
  try {
    return validateSpec(migrateSpecV8(input, { styling: 'v9' }).spec);
  } catch {
    // The original errors explain the document better than a failed migration does.
    return result;
  }
}
