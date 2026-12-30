/** Shape check for a project's `dataOrigin`: where its source rows came from. */

import type { QueryParam } from '../assistant/find-data';
import { ProjectFormatError } from '../errors';
import { isPlainObject, isStringList } from './fields';

/** `YYYY-MM-DDTHH:MM` followed by anything `Date.parse` accepts (seconds, fraction, zone). */
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** A scalar that can bind to one query placeholder. */
export function isQueryParam(value: unknown): value is QueryParam {
  if (typeof value === 'number') return Number.isFinite(value);
  return value === null || typeof value === 'string' || typeof value === 'boolean';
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
  return typeof value === 'string' && value.trim() !== '';
}

function isQueryText(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

/** Each field of a data origin, the test it must pass and what the refusal says it must be, in report order. */
const FIELD_CHECKS: [field: string, isValid: (value: unknown) => boolean, expectation: string][] = [
  ['kind', (value) => value === 'opendata', `'opendata'`],
  ['originalCredit', (text) => text === undefined || isNonEmptyText(text), 'non-empty text'],
  ['title', isNonEmptyText, 'non-empty text'],
  [
    'datasets',
    (value) => isStringList(value) && value.length > 0 && value.every((item) => item.trim() !== ''),
    'a non-empty list of dataset names',
  ],
  ['sql', isQueryText, 'the query text'],
  [
    'params',
    (value) => Array.isArray(value) && value.every(isQueryParam),
    'a list of text, numbers, true, false or null',
  ],
  ['retrievedAt', isIsoDateTime, 'a date and time such as 2026-12-02T09:30:00Z'],
  ['url', isWebUrl, 'an http or https address'],
];

/**
 * Checks a project's `dataOrigin` field.
 * @throws {ProjectFormatError} Naming `dataOrigin.<field>` and what it must be when a field is missing or has the wrong shape.
 */
export function checkDataOrigin(value: unknown): void {
  if (!isPlainObject(value))
    throw new ProjectFormatError(`The project's "dataOrigin" field must be an object.`);
  for (const [field, isValid, expectation] of FIELD_CHECKS) {
    if (!isValid(value[field]))
      throw new ProjectFormatError(
        `The project's "dataOrigin.${field}" field must be ${expectation}.`,
      );
  }
}
