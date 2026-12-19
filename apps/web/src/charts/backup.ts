/** Packages stored library charts into backup zip archives that Import projects accepts. */

import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartRecord } from '@openstudio/library/types';
import { strToU8, type Zippable, zipSync } from 'fflate';
import { MAX_IMPORT_FILES, MAX_IMPORT_TOTAL_BYTES } from './import-limits';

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

interface BackupPart {
  entries: Zippable;
  count: number;
  bytes: number;
}

function emptyPart(): BackupPart {
  return { entries: {}, count: 0, bytes: 0 };
}

function fitsImport(part: BackupPart, size: number): boolean {
  return part.count + 1 <= MAX_IMPORT_FILES && part.bytes + size <= MAX_IMPORT_TOTAL_BYTES;
}

/**
 * Serializes all non-deleted `records` into one or more zip archives, starting a new one
 * whenever the next chart would take an archive past what Import projects accepts from one
 * zip (500 files, 100 MB uncompressed). Writes `.studio.json` for readable charts and
 * `.raw.json` for damaged or newer ones, with entry names unique across every archive.
 * Returns one archive, empty, when there are no live charts.
 */
export function backupZips(
  records: ChartRecord[],
  extraEntries: { name: string; bytes: Uint8Array }[] = [],
  _projects: readonly LibraryProject[] = [],
): Uint8Array[] {
  const parts = [emptyPart()];
  const used = new Set<string>();
  const entries = [...extraEntries];
  for (const record of records) {
    if (record.meta.deletedAt !== undefined) continue;
    const extension = record.meta.status === 'ok' ? '.studio.json' : '.raw.json';
    const stem = `${slugFor(record.meta.title)}-${idPrefixFor(record.meta.id)}`;
    const name = uniqueEntryName(used, stem, extension);
    entries.push({ name, bytes: strToU8(record.body) });
  }
  for (const { name, bytes } of entries) {
    let part = parts[parts.length - 1];
    if (part.count > 0 && !fitsImport(part, bytes.byteLength)) {
      part = emptyPart();
      parts.push(part);
    }
    part.entries[name] = bytes;
    part.count += 1;
    part.bytes += bytes.byteLength;
  }
  return parts.map((part) => zipSync(part.entries));
}

/**
 * Formats a backup archive filename in local time, so the date matches the author's
 * calendar: `openstudio-backup-YYYY-MM-DD.zip` for the first archive and
 * `openstudio-backup-YYYY-MM-DD-part-N.zip` for archive N after it.
 * @throws {RangeError} When `now` is not a finite timestamp or `part` is not a whole number from 1.
 */
export function backupName(now: number, part = 1): string {
  if (!Number.isFinite(now)) throw new RangeError('Backup timestamp must be a finite number.');
  if (!Number.isInteger(part) || part < 1)
    throw new RangeError(`Backup part must be a whole number from 1, not ${part}.`);
  const date = new Date(now);
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const suffix = part === 1 ? '' : `-part-${part}`;
  return `openstudio-backup-${year}-${month}-${day}${suffix}.zip`;
}
