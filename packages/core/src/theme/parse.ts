/** Validates a theme body or theme file into a StudioTheme. */

import { ProjectFormatError } from '../errors';
import type { StudioTheme } from './types';

/** A theme body or file that is not a valid theme; the message names the field. */
export class ThemeFormatError extends ProjectFormatError {}

/**
 * Checks `value` is a version 1 theme and returns it typed.
 * @throws {ThemeFormatError} Naming the first field that is missing or invalid.
 */
export function parseTheme(_value: unknown): StudioTheme {
  throw new Error('not implemented');
}
