/** Validates a theme body or theme file into a StudioTheme. */

import { ProjectFormatError } from '../errors';
import { isPlainObject } from '../project-format/fields';
import type { StudioTheme } from './types';

/** A theme body or file that is not a valid theme; the message names the field. */
export class ThemeFormatError extends ProjectFormatError {}

function refuse(path: string, problem: string): never {
  throw new ThemeFormatError(`The theme's "${path}" field ${problem}.`);
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (!isPlainObject(value)) refuse(path, 'must be an object');
  return value;
}

/**
 * Checks the stored body and optional embedded font data.
 * @throws {ThemeFormatError} Naming the first field that is missing or invalid.
 */
function checkTheme(value: unknown): asserts value is StudioTheme {
  const theme = object(value, 'theme');
  if (theme.format !== 'openstudio-theme') refuse('format', 'must be "openstudio-theme"');
  if (theme.version !== 1) refuse('version', 'must be 1');
  if (typeof theme.id !== 'string' || !/^[a-z0-9-]+$/.test(theme.id))
    refuse('id', 'may use only lowercase letters, digits and hyphens');
  if (typeof theme.name !== 'string' || !theme.name.trim()) refuse('name', 'must be nonempty text');
  object(theme.config, 'config');
  if (!Array.isArray(theme.fonts) || theme.fonts.length > 4)
    refuse('fonts', 'must be a list of at most four fonts');
  for (const [index, value] of theme.fonts.entries()) {
    const path = `fonts.${index}`;
    const font = object(value, path);
    if (typeof font.family !== 'string' || !/^[A-Za-z0-9 _-]{1,64}$/.test(font.family))
      refuse(
        `${path}.family`,
        'may use only letters, digits, spaces, hyphens and underscores, up to 64 characters',
      );
    if (typeof font.weight !== 'string' || !/^\d+(?: \d+)?$/.test(font.weight))
      refuse(`${path}.weight`, 'must be a number string or a range such as "100 900"');
    if (font.style !== 'normal' && font.style !== 'italic')
      refuse(`${path}.style`, 'must be "normal" or "italic"');
    if (typeof font.assetId !== 'string') refuse(`${path}.assetId`, 'must be text');
    if (font.data !== undefined && typeof font.data !== 'string')
      refuse(`${path}.data`, 'must be text');
  }
  const footer = object(theme.footer, 'footer');
  if (typeof footer.attribution !== 'boolean')
    refuse('footer.attribution', 'must be true or false');
}

/** Validates the envelope. @throws ThemeFormatError Naming the first invalid field. */
export function parseTheme(value: unknown): StudioTheme {
  checkTheme(value);
  return value;
}
