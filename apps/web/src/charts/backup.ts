/**
 * Packages stored library charts, and the projects they are filed in, into backup zip archives
 * that Import projects accepts.
 */

import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta, ChartRecord, ChartStore } from '@openstudio/library/types';
import { strToU8, type Zippable, zipSync } from 'fflate';
import { MAX_IMPORT_FILES, MAX_IMPORT_TOTAL_BYTES } from './import-limits';
import {
  type ArchivedProject,
  archivedProject,
  PROJECTS_ENTRY,
  PROJECTS_FORMAT,
} from './project-archive';

const MAX_SLUG_LENGTH = 60;
const ID_PREFIX_LENGTH = 8;
const DEFAULT_SLUG = 'chart';
const DEFAULT_ID_PREFIX = 'chart';
const DEFAULT_SELECTION_NAME = 'openstudio-charts';
const utf8 = new TextEncoder();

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

function byteLength(value: unknown): number {
  return utf8.encode(JSON.stringify(value)).byteLength;
}

/** Filing for one archive, built entry by entry, that knows its own encoded size in advance. */
interface ProjectsFileDraft {
  /** An upper bound on the encoded size in bytes, or 0 while the draft has nothing to write. */
  readonly bytes: number;
  /** What `bytes` would be after `assign(entry, projectId)`. */
  bytesWith(entry: string, projectId: string | undefined): number;
  /** Records that `entry` belongs to `projectId`; an unknown project or no project adds nothing. */
  assign(entry: string, projectId: string | undefined): void;
  /** Lists `projectId` even when no entry in this archive belongs to it. */
  include(projectId: string): void;
  /** The encoded `projects.json`. */
  encode(): Uint8Array;
}

/**
 * Starts the filing of one archive. `known` is every project the backup may list; an
 * assignment to any other id except the examples group is left out.
 */
function createProjectsDraft(known: ReadonlyMap<string, ArchivedProject>): ProjectsFileDraft {
  const listed = new Map<string, ArchivedProject>();
  const assignments: Record<string, string> = Object.create(null);
  // Each list item costs its JSON plus one separator, so the sum never undercounts.
  const header = byteLength({ ...PROJECTS_FORMAT, projects: [], assignments: {} });
  let bytes = 0;

  const projectCost = (projectId: string) => {
    const project = known.get(projectId);
    return project && !listed.has(projectId) ? byteLength(project) + 1 : 0;
  };
  const isFileable = (projectId: string | undefined): projectId is string =>
    projectId !== undefined && (projectId === EXAMPLES_ID || known.has(projectId));
  const grown = (added: number) => (added === 0 ? bytes : (bytes || header) + added);

  return {
    get bytes() {
      return bytes;
    },
    bytesWith(entry, projectId) {
      if (!isFileable(projectId)) return bytes;
      return grown(byteLength(entry) + byteLength(projectId) + 2 + projectCost(projectId));
    },
    assign(entry, projectId) {
      if (!isFileable(projectId)) return;
      bytes = this.bytesWith(entry, projectId);
      assignments[entry] = projectId;
      const project = known.get(projectId);
      if (project) listed.set(projectId, project);
    },
    include(projectId) {
      const project = known.get(projectId);
      if (!project) return;
      bytes = grown(projectCost(projectId));
      listed.set(projectId, project);
    },
    encode() {
      const file = { ...PROJECTS_FORMAT, projects: [...listed.values()], assignments };
      return strToU8(JSON.stringify(file));
    },
  };
}

interface BackupEntry {
  name: string;
  bytes: Uint8Array;
  projectId?: string;
}

interface BackupPart {
  entries: Zippable;
  count: number;
  bytes: number;
  filing: ProjectsFileDraft;
}

function emptyPart(known: ReadonlyMap<string, ArchivedProject>): BackupPart {
  return { entries: {}, count: 0, bytes: 0, filing: createProjectsDraft(known) };
}

/** Whether `entry`, with its filing, keeps `part` within what Import projects accepts from one zip. */
function fitsImport(part: BackupPart, entry: BackupEntry): boolean {
  const filingBytes = part.filing.bytesWith(entry.name, entry.projectId);
  const files = part.count + 1 + (filingBytes > 0 ? 1 : 0);
  return (
    files <= MAX_IMPORT_FILES &&
    part.bytes + entry.bytes.byteLength + filingBytes <= MAX_IMPORT_TOTAL_BYTES
  );
}

function chartEntries(records: ChartRecord[]): BackupEntry[] {
  const used = new Set<string>();
  const entries: BackupEntry[] = [];
  for (const { meta, body } of records) {
    if (meta.deletedAt !== undefined) continue;
    const extension = meta.status === 'ok' ? '.studio.json' : '.raw.json';
    const name = uniqueEntryName(used, `${slugFor(meta.title)}-${idPrefixFor(meta.id)}`, extension);
    entries.push({ name, bytes: strToU8(body), projectId: meta.projectId });
  }
  return entries;
}

function zipPart({ entries, filing }: BackupPart): Uint8Array {
  return zipSync(filing.bytes > 0 ? { ...entries, [PROJECTS_ENTRY]: filing.encode() } : entries);
}

/**
 * Serializes all non-deleted `records` into one or more zip archives, starting a new one
 * whenever the next chart would take an archive past what Import projects accepts from one
 * zip (500 files, 100 MB uncompressed). Writes `.studio.json` for readable charts and
 * `.raw.json` for damaged or newer ones, with entry names unique across every archive.
 * Each archive whose charts are filed gets its own `projects.json`, counted toward its limits,
 * listing those charts' projects and assignments by entry name; the first archive also lists
 * the `projects` no chart belongs to. Returns one archive, empty, when there is nothing to back up.
 */
export function backupZips(
  records: ChartRecord[],
  extraEntries: { name: string; bytes: Uint8Array }[] = [],
  projects: readonly LibraryProject[] = [],
): Uint8Array[] {
  const known = new Map(projects.map((project) => [project.id, archivedProject(project)]));
  const charts = chartEntries(records);
  const parts = [emptyPart(known)];
  const filed = new Set(charts.map(({ projectId }) => projectId));
  for (const id of known.keys()) if (!filed.has(id)) parts[0].filing.include(id);
  const entries: BackupEntry[] = [...extraEntries, ...charts];
  for (const entry of entries) {
    let part = parts[parts.length - 1];
    if (part.count > 0 && !fitsImport(part, entry)) {
      part = emptyPart(known);
      parts.push(part);
    }
    part.filing.assign(entry.name, entry.projectId);
    part.entries[entry.name] = entry.bytes;
    part.count += 1;
    part.bytes += entry.bytes.byteLength;
  }
  return parts.map(zipPart);
}

/** The archives of a chosen set of charts, and the titles of the charts no longer stored. */
export interface SelectionBackup {
  archives: Uint8Array[];
  missing: string[];
}

/**
 * Backs up the chosen `charts` as {@link backupZips} does, with only the projects they are
 * filed in and no other chart. A chart chosen from Trash is included, since the author picked
 * it; it imports as a live chart.
 * @throws StoreUnavailableError or another store error when a chart or the projects cannot be read.
 */
export async function backupSelection(
  store: ChartStore,
  charts: readonly ChartMeta[],
  projectId?: string,
): Promise<SelectionBackup> {
  const records: ChartRecord[] = [];
  const missing: string[] = [];
  for (const chart of charts) {
    const record = await store.get(chart.id);
    if (!record) {
      missing.push(chart.title);
      continue;
    }
    const { deletedAt: _chosenFromTrash, ...meta } = record.meta;
    records.push({ ...record, meta });
  }
  const filedIn = new Set(records.flatMap(({ meta }) => meta.projectId ?? []));
  if (projectId) filedIn.add(projectId);
  const projects = filedIn.size > 0 ? await store.projects.list() : [];
  const scoped = projects.filter(({ id }) => id !== EXAMPLES_ID && filedIn.has(id));
  return { archives: backupZips(records, [], scoped), missing };
}

function archiveName(stem: string, now: number, part: number): string {
  if (!Number.isFinite(now)) throw new RangeError('Backup timestamp must be a finite number.');
  if (!Number.isInteger(part) || part < 1)
    throw new RangeError(`Backup part must be a whole number from 1, not ${part}.`);
  const date = new Date(now);
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const suffix = part === 1 ? '' : `-part-${part}`;
  return `${stem}-${year}-${month}-${day}${suffix}.zip`;
}

/**
 * Formats a backup archive filename in local time, so the date matches the author's
 * calendar: `openstudio-backup-YYYY-MM-DD.zip` for the first archive and
 * `openstudio-backup-YYYY-MM-DD-part-N.zip` for archive N after it.
 * @throws {RangeError} When `now` is not a finite timestamp or `part` is not a whole number from 1.
 */
export function backupName(now: number, part = 1): string {
  return archiveName('openstudio-backup', now, part);
}

/**
 * Formats the filename of a download of chosen charts like {@link backupName}, starting with
 * `name` as a slug (a project's name, say) or `openstudio-charts` without one. A name with no
 * ASCII letters or digits becomes `chart`, as a chart entry's does.
 * @throws {RangeError} When `now` is not a finite timestamp or `part` is not a whole number from 1.
 */
export function selectionName(name: string | undefined, now: number, part = 1): string {
  return archiveName(name === undefined ? DEFAULT_SELECTION_NAME : slugFor(name), now, part);
}
