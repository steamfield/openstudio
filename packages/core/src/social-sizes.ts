/** Named frames shared by saved layouts, the editor catalog and exact image output. */
import { ProjectFormatError } from './errors';
import { isPlainObject } from './project-format/fields';

/** A portable, immutable frame definition. */
export interface SocialTarget {
  id: string;
  name: string;
  width: number;
  height: number;
  recipe: string;
}

function preset(slug: string, name: string, width: number, height: number): SocialTarget {
  return { id: `builtin:${slug}`, name, width, height, recipe: `${slug}-v1` };
}

/** Stable export order. Never reuse an id after changing its rendering policy. */
export const SOCIAL_TARGETS: readonly SocialTarget[] = [
  preset('instagram-portrait', 'Instagram portrait', 1080, 1350),
  preset('instagram-square', 'Instagram square', 1080, 1080),
  preset('instagram-story', 'Instagram story', 1080, 1920),
  preset('linkedin-landscape', 'LinkedIn landscape', 1200, 628),
  preset('reddit-landscape', 'Reddit landscape', 1440, 1080),
  preset('tiktok-vertical', 'TikTok vertical', 720, 1280),
];

function pixels(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 320 && value <= 2400;
}

/** Normalize whitespace for display and duplicate detection. */
export function socialName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

function checkedName(name: unknown): string {
  const clean = typeof name === 'string' ? socialName(name) : '';
  if (
    typeof name !== 'string' ||
    !clean ||
    Array.from(clean).length > 48 ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(name)
  )
    throw new ProjectFormatError('Use 1 to 48 visible characters for the size name.');
  return clean;
}

/** Checks a personal frame at the boundary where it is created.
 * @throws ProjectFormatError for a malformed name, id or pixel pair.
 */
export function customSocialTarget(
  id: unknown,
  name: unknown,
  width: unknown,
  height: unknown,
): SocialTarget {
  if (
    typeof id !== 'string' ||
    !/^custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
  )
    throw new ProjectFormatError('This size has an invalid ID.');
  const clean = checkedName(name);
  if (!pixels(width) || !pixels(height))
    throw new ProjectFormatError('Use whole pixels from 320 to 2400 for each side.');
  return { id, name: clean, width, height, recipe: 'custom-v1' };
}

/** Checks the exact serialized form, including pinned built-in dimensions.
 * @throws ProjectFormatError for an unknown, incomplete or altered definition.
 */
export function readSocialTarget(value: unknown): SocialTarget {
  if (isPlainObject(value) && Object.keys(value).length === 5) {
    const known = SOCIAL_TARGETS.find(({ id }) => value.id === id);
    const target = known ?? customSocialTarget(value.id, value.name, value.width, value.height);
    if (
      Object.entries(target).every(
        ([key, expected]) => Object.hasOwn(value, key) && value[key] === expected,
      )
    )
      return target;
  }
  throw new ProjectFormatError('This social size has an invalid or unsupported definition.');
}

/** Saved built-in names can predate the current display label. Only the catalog sets that label.
 * @throws ProjectFormatError for an invalid name or a change to the identity, pixels or recipe.
 */
export function readSavedSocialTarget(value: unknown): SocialTarget {
  if (isPlainObject(value)) {
    const known = SOCIAL_TARGETS.find(({ id }) => value.id === id);
    if (known && Object.hasOwn(value, 'name') && checkedName(value.name) === value.name)
      return readSocialTarget({ ...value, name: known.name });
  }
  return readSocialTarget(value);
}

/** Logical chart dimensions and its origin in the final raster. */
export function socialGeometry(target: SocialTarget) {
  const { width, height, recipe } = target;
  switch (recipe) {
    case 'instagram-story-v1':
      return { width: 432, height: 540, left: 0, top: 285, density: 2.5 };
    case 'tiktok-vertical-v1':
      return { width: 432, height: 534, left: 0, top: 192, density: 1.5 };
    default: {
      const density =
        recipe === 'linkedin-landscape-v1' ? 1.5 : Math.min(width / 432, height / 360);
      return { width: width / density, height: height / density, left: 0, top: 0, density };
    }
  }
}
