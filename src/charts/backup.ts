/** Packages stored library charts into a backup zip archive. */

import { strToU8, type Zippable, zipSync } from 'fflate';
import type { ChartRecord } from '../store/types';

const MAX_SLUG_LENGTH = 60;
const ID_PREFIX_LENGTH = 8;
const DEFAULT_SLUG = 'chart';
const DEFAULT_ID_PREFIX = 'chart';

function slugFor(title: string): string {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const capped = ascii.slice(0, MAX_SLUG_LENGTH).replace(/-+$/, '');
  return capped || DEFAULT_SLUG;
}

function idPrefixFor(id: string): string {
  const safe = id.replace(/[^A-Za-z0-9-]/g, '').slice(0, ID_PREFIX_LENGTH);
  return safe || DEFAULT_ID_PREFIX;
}

function uniqueEntryName(used: Set<string>, stem: string, extension: string): string {
  const base = `${stem}${extension}`;
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let suffix = 2;
  while (used.has(`${stem}-${suffix}${extension}`)) suffix++;
  const candidate = `${stem}-${suffix}${extension}`;
  used.add(candidate);
  return candidate;
}

/**
 * Serializes all non-deleted `records` into a zip archive.
 * Writes `.studio.json` for readable charts and `.raw.json` for damaged or newer ones.
 */
export function backupZip(records: ChartRecord[]): Uint8Array {
  const entries: Zippable = {};
  const used = new Set<string>();
  for (const record of records) {
    if (record.meta.deletedAt !== undefined) continue;
    const extension = record.meta.status === 'ok' ? '.studio.json' : '.raw.json';
    const stem = `${slugFor(record.meta.title)}-${idPrefixFor(record.meta.id)}`;
    const name = uniqueEntryName(used, stem, extension);
    entries[name] = strToU8(record.body);
  }
  return zipSync(entries);
}

/**
 * Formats the backup archive filename as `openstudio-backup-YYYY-MM-DD.zip` in local time,
 * so the date matches the author's calendar.
 * @throws {RangeError} When `now` is not a finite timestamp.
 */
export function backupName(now: number): string {
  if (!Number.isFinite(now)) throw new RangeError('Backup timestamp must be a finite number.');
  const date = new Date(now);
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `openstudio-backup-${year}-${month}-${day}.zip`;
}
