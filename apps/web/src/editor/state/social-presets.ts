/**
 * Personal social sizes kept in this browser: one subscribed snapshot for every surface, the
 * three changes it accepts, and the warning shown when storage cannot keep them. Charts never
 * read or write this list; a chart keeps its own copy of each size it adjusts.
 */

import type { SocialTarget } from '@openstudio/core/social-sizes';
import { useSyncExternalStore } from 'react';
import {
  type PresetRead,
  parseSocialPresets,
  SocialPresetConflictError,
  serializeSocialPresets,
  withPresetAdded,
  withPresetRemoved,
  withPresetRenamed,
} from './social-preset-records';

export { SocialPresetConflictError } from './social-preset-records';

/** The browser storage key. Its value is `{version, sizes}`; see `social-preset-records.ts`. */
export const SOCIAL_PRESETS_KEY = 'openstudio.social-sizes.v1';

/** The personal sizes and, when storage is in trouble, a sentence saying so. */
export interface SocialPresetSnapshot {
  /** Personal sizes in saved order. Built-in sizes are not included. */
  presets: readonly SocialTarget[];
  /** What went wrong with browser storage and what it means for the list. */
  warning?: string;
}

type PresetEdit = (presets: readonly SocialTarget[]) => readonly SocialTarget[];

const READ_DENIED =
  'This browser blocked saved sizes. Only the standard sizes are listed, and changes are kept until you reload this page.';
const UNREADABLE =
  'Saved sizes in this browser could not be read. Only the standard sizes are listed, and saving a size replaces the unreadable list.';
const NEWER =
  'Saved sizes in this browser come from a newer version of OpenStudio. They are not listed here, and changes are kept until you reload this page.';
const STORAGE_FULL =
  'Browser storage is full, so size changes are kept until you reload this page. Free up browser storage to keep them.';
const WRITE_REFUSED =
  'This browser refused to save sizes, so changes are kept until you reload this page.';

// Changes storage refused, replayed over every read so this page keeps them, until a write
// succeeds. Replaying by ID merges them with what other tabs saved in the meantime.
let pageOnlyEdits: PresetEdit[] = [];
let writeWarning: string | undefined;
let revision = 0;
let cached: {
  raw: string | null;
  denied: boolean;
  revision: number;
  snapshot: SocialPresetSnapshot;
} = { raw: null, denied: false, revision: -1, snapshot: { presets: [] } };
const listeners = new Set<() => void>();

function readStored(): { raw: string | null; denied: boolean } {
  try {
    return { raw: localStorage.getItem(SOCIAL_PRESETS_KEY), denied: false };
  } catch (cause) {
    console.warn('Could not read saved social sizes from browser storage.', cause);
    return { raw: null, denied: true };
  }
}

/** Applies earlier page-only edits, dropping one another tab has since made impossible. */
function replayPageOnly(presets: readonly SocialTarget[]): readonly SocialTarget[] {
  return pageOnlyEdits.reduce((list, edit) => {
    try {
      return edit(list);
    } catch (cause) {
      if (cause instanceof SocialPresetConflictError) return list;
      throw cause;
    }
  }, presets);
}

function skippedSentence(count: number): string | undefined {
  if (count === 0) return undefined;
  return count === 1
    ? '1 saved size could not be read and is left out.'
    : `${count} saved sizes could not be read and are left out.`;
}

function readWarning(read: PresetRead, denied: boolean): string | undefined {
  if (denied) return READ_DENIED;
  if (read.unreadable === 'newer') return NEWER;
  if (read.unreadable === 'shape') return UNREADABLE;
  return skippedSentence(read.skipped);
}

/**
 * The personal sizes, the same object until storage or this page changes them.
 * @throws Never: storage failures become the snapshot's warning.
 */
export function readSocialPresets(): SocialPresetSnapshot {
  const { raw, denied } = readStored();
  if (cached.raw === raw && cached.denied === denied && cached.revision === revision)
    return cached.snapshot;
  const read = parseSocialPresets(raw);
  const warnings = [readWarning(read, denied), writeWarning].filter(Boolean);
  const snapshot: SocialPresetSnapshot = { presets: replayPageOnly(read.presets) };
  if (warnings.length) snapshot.warning = warnings.join(' ');
  cached = { raw, denied, revision, snapshot };
  return snapshot;
}

function writeFailure(cause: unknown): string {
  return cause instanceof DOMException && cause.name === 'QuotaExceededError'
    ? STORAGE_FULL
    : WRITE_REFUSED;
}

/**
 * Applies one edit to the latest stored list and saves it. When storage refuses, or holds a list
 * this page must not overwrite, the edit is kept for this page and the snapshot warns.
 * @throws SocialPresetConflictError from the edit, before anything changes.
 */
function commit(edit: PresetEdit): void {
  const { raw, denied } = readStored();
  const read = parseSocialPresets(raw);
  const next = edit(replayPageOnly(read.presets));
  const edits = [...pageOnlyEdits, edit];
  if (denied || read.unreadable === 'newer') {
    pageOnlyEdits = edits;
  } else {
    try {
      localStorage.setItem(SOCIAL_PRESETS_KEY, serializeSocialPresets(next));
      pageOnlyEdits = [];
      writeWarning = undefined;
    } catch (cause) {
      console.warn('Could not save social sizes in browser storage.', cause);
      pageOnlyEdits = edits;
      writeWarning = writeFailure(cause);
    }
  }
  revision += 1;
  for (const listener of listeners) listener();
}

/**
 * Saves a new personal size after the others.
 * @throws SocialPresetConflictError when its ID or name is already saved.
 */
export function addSocialPreset(target: SocialTarget): void {
  commit((presets) => withPresetAdded(presets, target));
}

/**
 * Renames a personal size in place. Its ID and pixels stay, so charts that adjusted it still match.
 * @throws SocialPresetConflictError when the saved size changed since `original` was read, or the
 * name belongs to another size.
 */
export function renameSocialPreset(original: SocialTarget, name: string): void {
  commit((presets) => withPresetRenamed(presets, original, name));
}

/**
 * Deletes a personal size from this browser. Charts keep their own copies.
 * @throws SocialPresetConflictError when the saved size changed or was deleted since `original`
 * was read.
 */
export function removeSocialPreset(original: SocialTarget): void {
  commit((presets) => withPresetRemoved(presets, original));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SOCIAL_PRESETS_KEY || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The personal sizes, following changes from this tab and others. */
export function useSocialPresets(): SocialPresetSnapshot {
  return useSyncExternalStore(subscribe, readSocialPresets);
}
