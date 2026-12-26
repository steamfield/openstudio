/**
 * A chart as a flat list of settings, each filed under the part it belongs to. Two charts are
 * compared part by part, so every module here only has to say where a saved value belongs.
 */
import { isPlainObject } from '../project-format/fields';
import type { ChartPart } from './names';

/** One saved value: the part it belongs to and where in the project it was read. */
export interface Setting {
  part: ChartPart;
  path: string;
  value: unknown;
}

/**
 * Where a key's value belongs: a part, `follows` for a value prepared from other saved values, or
 * `split` when its own keys belong to several parts and are read by a function of their own.
 */
export type KeyPart = ChartPart | 'follows' | 'split';

/** Every key of every member of a union, so a table of keys can be checked against the types. */
export type KeyOf<T> = T extends unknown ? keyof T : never;

/** The part a known key belongs to; a key the table doesn't name is `other`. */
export type KeyParts = Readonly<Record<string, KeyPart>>;

/** The settings of `value`, one per key, filed by `parts`. */
export function settingsByKey(value: unknown, parts: KeyParts, path: string): Setting[] {
  if (!isPlainObject(value)) return [];
  return Object.entries(value).flatMap(([key, saved]) => {
    const part = Object.hasOwn(parts, key) ? parts[key] : 'other';
    if (part === 'follows' || part === 'split') return [];
    return [{ part, path: `${path}.${key}`, value: saved }];
  });
}

/**
 * `value` without the empty objects and undefined keys an editor control leaves behind when a
 * setting goes back to automatic. Undefined when nothing is left.
 */
export function withoutEmpty(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutEmpty);
  if (!isPlainObject(value)) return value;
  const kept = Object.entries(value).flatMap(([key, child]) => {
    const left = withoutEmpty(child);
    return left === undefined ? [] : [[key, left] as const];
  });
  return kept.length ? Object.fromEntries(kept) : undefined;
}
