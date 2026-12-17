/**
 * The stored form of personal social sizes: reading it back from text, writing it out, and the
 * checked edits (add, rename, remove) that every change goes through. No storage access here.
 */

import { isPlainObject } from '@openstudio/core/project-format/fields';
import {
  customSocialTarget,
  SOCIAL_TARGETS,
  type SocialTarget,
  socialName,
} from '@openstudio/core/social-sizes';

/** The list format this build reads and writes. A higher number is never overwritten. */
export const SOCIAL_PRESETS_VERSION = 1;

/** A personal size change refused because the stored list moved on or the name is in use. */
export class SocialPresetConflictError extends Error {
  override name = 'SocialPresetConflictError';

  /** @param field `name` when the refusal belongs under the name field. */
  constructor(
    message: string,
    readonly field?: 'name',
  ) {
    super(message);
  }
}

/** What reading the stored text found. */
export interface PresetRead {
  /** Valid personal sizes in stored order. */
  presets: readonly SocialTarget[];
  /** Entries left out because they were malformed or repeated an earlier name or ID. */
  skipped: number;
  /** `shape` for text that is not a list this build knows, `newer` for a later format. */
  unreadable?: 'shape' | 'newer';
}

const STORED_KEYS = ['height', 'id', 'name', 'width'];

/** The key used to compare names: normalized and lowercased without locale rules. */
function nameKey(name: string): string {
  return socialName(name).toLowerCase();
}

/**
 * Whether a size other than `exceptId` already uses this name, built-in sizes included.
 * @param exceptId The size being renamed, which may keep its own name.
 */
export function isSocialNameTaken(
  name: string,
  presets: readonly SocialTarget[],
  exceptId?: string,
): boolean {
  const key = nameKey(name);
  return [...SOCIAL_TARGETS, ...presets].some(
    (target) => target.id !== exceptId && nameKey(target.name) === key,
  );
}

function readEntry(value: unknown): SocialTarget | undefined {
  if (!isPlainObject(value)) return undefined;
  if (Object.keys(value).sort().join() !== STORED_KEYS.join()) return undefined;
  try {
    return customSocialTarget(value.id, value.name, value.width, value.height);
  } catch {
    // A malformed entry is counted as skipped and disclosed by the caller.
    return undefined;
  }
}

/** Reads stored text, keeping the first valid entry per ID and name. `null` means none saved. */
export function parseSocialPresets(raw: string | null): PresetRead {
  if (raw === null) return { presets: [], skipped: 0 };
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return { presets: [], skipped: 0, unreadable: 'shape' };
  }
  if (!isPlainObject(stored)) return { presets: [], skipped: 0, unreadable: 'shape' };
  const { version, sizes } = stored;
  if (Number.isInteger(version) && (version as number) > SOCIAL_PRESETS_VERSION)
    return { presets: [], skipped: 0, unreadable: 'newer' };
  if (version !== SOCIAL_PRESETS_VERSION || !Array.isArray(sizes))
    return { presets: [], skipped: 0, unreadable: 'shape' };
  const presets: SocialTarget[] = [];
  for (const value of sizes) {
    const target = readEntry(value);
    if (
      target &&
      !presets.some(({ id }) => id === target.id) &&
      !isSocialNameTaken(target.name, presets)
    )
      presets.push(target);
  }
  return { presets, skipped: sizes.length - presets.length };
}

/** The stored text for a list, holding only id, name, width and height per size. */
export function serializeSocialPresets(presets: readonly SocialTarget[]): string {
  return JSON.stringify({
    version: SOCIAL_PRESETS_VERSION,
    sizes: presets.map(({ id, name, width, height }) => ({ id, name, width, height })),
  });
}

function takenNameError(name: string): SocialPresetConflictError {
  return new SocialPresetConflictError(
    `“${socialName(name)}” is already a size. Choose another name.`,
    'name',
  );
}

/**
 * Why `original` can no longer be changed: another tab deleted it or changed its name or pixels.
 * Undefined while the saved record still matches.
 */
export function presetConflict(
  presets: readonly SocialTarget[],
  original: SocialTarget,
): string | undefined {
  const current = presets.find(({ id }) => id === original.id);
  if (!current) return `“${original.name}” was deleted in another tab.`;
  if (
    current.name !== original.name ||
    current.width !== original.width ||
    current.height !== original.height
  )
    return `“${original.name}” changed in another tab. Close this dialog and open the size again.`;
  return undefined;
}

/** The saved record for `original`, refused when another tab changed or deleted it. */
function currentRecord(presets: readonly SocialTarget[], original: SocialTarget): SocialTarget {
  const conflict = presetConflict(presets, original);
  if (conflict) throw new SocialPresetConflictError(conflict);
  return original;
}

/**
 * The list with `target` appended.
 * @throws SocialPresetConflictError when its ID or name is already saved.
 */
export function withPresetAdded(
  presets: readonly SocialTarget[],
  target: SocialTarget,
): readonly SocialTarget[] {
  if (presets.some(({ id }) => id === target.id))
    throw new SocialPresetConflictError('This size is already saved in this browser.');
  if (isSocialNameTaken(target.name, presets)) throw takenNameError(target.name);
  return [...presets, target];
}

/**
 * The list with `original` renamed in place, keeping its ID, pixels and position.
 * @throws SocialPresetConflictError when the saved record no longer matches `original` or the
 * name belongs to another size.
 */
export function withPresetRenamed(
  presets: readonly SocialTarget[],
  original: SocialTarget,
  name: string,
): readonly SocialTarget[] {
  const current = currentRecord(presets, original);
  if (isSocialNameTaken(name, presets, current.id)) throw takenNameError(name);
  const renamed = customSocialTarget(current.id, name, current.width, current.height);
  return presets.map((target) => (target.id === current.id ? renamed : target));
}

/**
 * The list without `original`.
 * @throws SocialPresetConflictError when the saved record was changed or already deleted.
 */
export function withPresetRemoved(
  presets: readonly SocialTarget[],
  original: SocialTarget,
): readonly SocialTarget[] {
  const current = currentRecord(presets, original);
  return presets.filter((target) => target.id !== current.id);
}
