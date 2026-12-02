/** Shape check for a project's `dataOrigin`: where its source rows came from. */

import { ProjectFormatError } from '../errors';
import { isPlainObject, isStringList } from './fields';

/** `YYYY-MM-DDTHH:MM` followed by anything `Date.parse` accepts (seconds, fraction, zone). */
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function isQueryParam(value: unknown): boolean {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function isIsoDateTime(value: unknown): boolean {
  return typeof value === 'string' && ISO_DATE_TIME.test(value) && !Number.isNaN(Date.parse(value));
}

function isWebUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    // An unparseable url is the refusal this check exists to make, so the parse error adds nothing.
    return false;
  }
}

function isNonEmptyText(value: unknown): boolean {
  return typeof value === 'string' && value !== '';
}

/** Each field of a data origin with the test it must pass, in the order they are reported. */
const FIELD_CHECKS: [field: string, isValid: (value: unknown) => boolean][] = [
  ['kind', (value) => value === 'opendata'],
  ['title', isNonEmptyText],
  ['datasets', (value) => isStringList(value) && value.length > 0],
  ['sql', (value) => typeof value === 'string'],
  ['params', (value) => Array.isArray(value) && value.every(isQueryParam)],
  ['retrievedAt', isIsoDateTime],
  ['url', isWebUrl],
];

/**
 * Checks a project's `dataOrigin` field.
 * @throws {ProjectFormatError} Naming `dataOrigin.<field>` when a field is missing or has the wrong shape.
 */
export function checkDataOrigin(value: unknown): void {
  if (!isPlainObject(value))
    throw new ProjectFormatError(`The project's "dataOrigin" field must be an object.`);
  for (const [field, isValid] of FIELD_CHECKS) {
    if (!isValid(value[field]))
      throw new ProjectFormatError(
        `The project's "dataOrigin.${field}" field is missing or invalid.`,
      );
  }
}
