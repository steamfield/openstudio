/** Validates a theme body or theme file into a StudioTheme. */

import { isSafeLogoSource } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { ProjectFormatError } from '../errors';
import { isPlainObject } from '../project-format/fields';
import { legacyPalette } from '../project-format/validate-spec';
import type { StudioTheme } from './types';

/** A theme body or file that is not a valid theme; the message names the field. */
export class ThemeFormatError extends ProjectFormatError {}

/** Largest decoded logo a theme takes (200 KB). */
export const MAX_LOGO_BYTES = 200 * 1024;

/** Longest brand line a theme's footer takes. */
const MAX_BRAND_LENGTH = 80;

/** Validates logo data independently of an in-progress theme draft. @throws {ThemeFormatError} */
export function checkThemeLogo(src: unknown): void {
  const message =
    'The theme\'s "config.logo.src" field must be a PNG or SVG data URL up to 200 KB.';
  if (typeof src !== 'string' || !isSafeLogoSource(src)) throw new ThemeFormatError(message);
  const comma = src.indexOf(',');
  const payload = src.slice(comma + 1);
  let bytes: Uint8Array;
  try {
    bytes = src.slice(0, comma).endsWith(';base64')
      ? Uint8Array.from(atob(payload), (char) => char.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(payload));
  } catch (cause) {
    throw new ThemeFormatError(message, { cause });
  }
  if (bytes.byteLength > MAX_LOGO_BYTES) throw new ThemeFormatError(message);
  if (src.startsWith('data:image/png;')) {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (
      bytes.length < 33 ||
      !signature.every((byte, index) => bytes[index] === byte) ||
      new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8) !== 13 ||
      String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR'
    )
      throw new ThemeFormatError(message);
  } else {
    let svg: string;
    try {
      svg = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (cause) {
      throw new ThemeFormatError(message, { cause });
    }
    const root = svg
      .replace(
        /^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE\s+svg(?:\s+(?:PUBLIC\s+(?:"[^"]*"|'[^']*')\s+(?:"[^"]*"|'[^']*')|SYSTEM\s+(?:"[^"]*"|'[^']*')))?\s*>\s*)?(?:<!--[\s\S]*?-->\s*)*/,
        '',
      )
      .match(/^<svg(?=[\s/>])((?:"[^"]*"|'[^']*'|[^'">])*)>/);
    const namespace =
      root &&
      Array.from(root[1].matchAll(/(?:^|\s)([\w:.-]+)\s*=\s*(["'])([\s\S]*?)\2/g)).find(
        (attribute) => attribute[1] === 'xmlns',
      )?.[3];
    if (namespace !== 'http://www.w3.org/2000/svg') throw new ThemeFormatError(message);
  }
}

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
  if (!isPlainObject(value))
    throw new ThemeFormatError('This is not a theme file: it must be a JSON object.');
  const theme = value;
  if (theme.format !== 'openstudio-theme') refuse('format', 'must be "openstudio-theme"');
  if (theme.version !== 1) refuse('version', 'must be 1');
  if (typeof theme.id !== 'string' || !/^[a-z0-9-]+$/.test(theme.id))
    refuse('id', 'may use only lowercase letters, digits and hyphens');
  if (typeof theme.name !== 'string' || !theme.name.trim()) refuse('name', 'must be nonempty text');
  const config = object(theme.config, 'config');
  if (isPlainObject(config.logo)) checkThemeLogo(config.logo.src);
  const { errors } = validateSpec({
    mark: 'bar',
    data: [{ category: 'A', value: 1 }],
    encoding: {
      x: { field: 'category', type: 'nominal' },
      y: { field: 'value', type: 'quantitative' },
    },
    theme: config,
  });
  if (errors.length) {
    const error = errors[0];
    const path = error.path
      .replace(/^\/theme(?:\/|$)/, '')
      .split('/')
      .filter(Boolean)
      .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
      .join('.');
    const dottedPath = path ? `theme.${path}` : 'theme';
    const prefix = [error.path, dottedPath].find((prefix) =>
      error.message.startsWith(`${prefix} `),
    );
    const message = prefix ? error.message.slice(prefix.length + 1) : error.message;
    refuse(path ? `config.${path}` : 'config', message.replace(/\.$/, ''));
  }
  if (isPlainObject(config.logo)) {
    const logo = config.logo;
    if (typeof logo.height !== 'number' || logo.height < 8 || logo.height > 96)
      refuse('config.logo.height', 'must be a number from 8 to 96');
    if (typeof logo.alt !== 'string' || !logo.alt.trim())
      refuse('config.logo.alt', 'must be nonempty text');
  }
  if (!Array.isArray(theme.fonts) || theme.fonts.length > 4)
    refuse('fonts', 'must be a list of at most four fonts');
  for (const [index, value] of theme.fonts.entries()) {
    const path = `fonts.${index}`;
    const font = object(value, path);
    if (
      typeof font.family !== 'string' ||
      !/^[A-Za-z0-9_-](?:[A-Za-z0-9 _-]{0,62}[A-Za-z0-9_-])?$/.test(font.family)
    )
      refuse(
        `${path}.family`,
        'may use only letters, digits, spaces, hyphens and underscores, up to 64 characters, without leading or trailing spaces',
      );
    if (typeof font.weight !== 'string' || !/^\d+(?: \d+)?$/.test(font.weight))
      refuse(`${path}.weight`, 'must be a number string or a range such as "100 900"');
    const weights = font.weight.split(' ').map(Number);
    if (
      weights.some((weight) => weight < 1 || weight > 1000) ||
      (weights.length === 2 && weights[0] > weights[1])
    )
      refuse(`${path}.weight`, 'must use numbers from 1 to 1000, with the lower weight first');
    if (font.style !== 'normal' && font.style !== 'italic')
      refuse(`${path}.style`, 'must be "normal" or "italic"');
    if (typeof font.assetId !== 'string') refuse(`${path}.assetId`, 'must be text');
    if (font.data !== undefined && typeof font.data !== 'string')
      refuse(`${path}.data`, 'must be text');
  }
  const footer = object(theme.footer, 'footer');
  if (typeof footer.attribution !== 'boolean')
    refuse('footer.attribution', 'must be true or false');
  if (
    footer.brand !== undefined &&
    (typeof footer.brand !== 'string' ||
      !footer.brand.trim() ||
      footer.brand.length > MAX_BRAND_LENGTH)
  )
    refuse('footer.brand', `must be text of 1 to ${MAX_BRAND_LENGTH} characters`);
}

/**
 * Reads a version 1 theme body or file, validating its identity, font descriptors, attribution
 * and config with OpenChart's spec validator. Embedded font data is retained as written.
 * @throws {ThemeFormatError} When the body is not an object or a field fails validation;
 * field errors name the first invalid path, including OpenChart config paths.
 */
export function parseTheme(value: unknown): StudioTheme {
  if (isPlainObject(value)) {
    const config = legacyPalette(value.config);
    if (config !== value.config) value = { ...value, config };
  }
  checkTheme(value);
  return value;
}
