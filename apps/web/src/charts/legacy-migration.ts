/** Copies legacy drafts into the chart library and maintains its first-run marker. */

import {
  parseProject,
  type SerializedProject,
  type StudioProject,
  serializeProjectWithSize,
} from '@openstudio/core/project';
import { ProjectUpgradeError } from '@openstudio/core/project-format/migrate-v1';
import { NewerProjectError } from '@openstudio/core/project-format/version';
import { newChartMeta } from '@openstudio/library/chart-record';
import { StaleWriteError } from '@openstudio/library/errors';
import type { ChartRecord, ChartStore } from '@openstudio/library/types';

/** The storage key used by the old single-chart editor. */
export const DRAFT_KEY = 'openchart.studio.draft.v1';
const RECOVERY_PREFIX = `${DRAFT_KEY}.recovery.`;
const DAMAGED_REASON = "This chart's file is damaged and cannot be opened here.";
const MIGRATION_FAILED = 'This browser could not migrate its saved drafts.';

/** The reserved chart ID for the saved draft. */
export const LEGACY_DRAFT_ID = 'legacy-draft';

/** The storage key for the draft digest and first-run seed decision. */
export const LIBRARY_MARKER_KEY = 'openchart.studio.library.v1';

/** Storage operations used to read legacy drafts and record migration progress. */
export type LegacyStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'>;

interface LibraryMarker {
  migratedDraft?: string | null;
  seeded: boolean;
}

/** Reads the library's draft digest and seed decision.
 * @throws DOMException when the browser refuses to read local storage.
 */
export function readLibraryMarker(storage: LegacyStorage): LibraryMarker {
  const raw = storage.getItem(LIBRARY_MARKER_KEY);
  if (raw === null) return { seeded: false };
  let marker: unknown;
  try {
    marker = JSON.parse(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.warn('The chart library marker is invalid. Startup will check the stored charts.');
    return { seeded: false };
  }
  if (typeof marker !== 'object' || marker === null) return { seeded: false };
  const seeded = 'seeded' in marker && marker.seeded === true;
  if (
    'migratedDraft' in marker &&
    (typeof marker.migratedDraft === 'string' || marker.migratedDraft === null)
  ) {
    return { seeded, migratedDraft: marker.migratedDraft };
  }
  return { seeded };
}

/** Records that the first-run seed decision was made.
 * @throws DOMException when the browser refuses to read or write local storage.
 */
export function markLibrarySeeded(storage: LegacyStorage): void {
  const marker = readLibraryMarker(storage);
  storage.setItem(LIBRARY_MARKER_KEY, JSON.stringify({ ...marker, seeded: true }));
}

async function draftDigest(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function damagedRecord(
  id: string,
  title: string,
  body: string,
  now: number,
  reason = DAMAGED_REASON,
): ChartRecord {
  return {
    meta: {
      id,
      title,
      typeLabel: 'Custom chart',
      createdAt: now,
      updatedAt: now,
      revision: 0,
      bytes: new TextEncoder().encode(body).length,
      formatVersion: null,
      status: 'damaged',
      statusReason: reason,
    },
    body,
  };
}

function draftRecord(raw: string, now: number, recoveryId?: string): ChartRecord {
  const id = recoveryId ?? LEGACY_DRAFT_ID;
  let project: StudioProject;
  let saved: SerializedProject;
  try {
    project = parseProject(raw);
    saved = serializeProjectWithSize(project);
  } catch (error) {
    const reason =
      error instanceof ProjectUpgradeError || error instanceof NewerProjectError
        ? error.message
        : DAMAGED_REASON;
    return damagedRecord(id, recoveryId ? 'Recovered draft' : 'Saved draft', raw, now, reason);
  }
  return {
    meta: {
      ...newChartMeta(
        project,
        now,
        recoveryId ? new TextEncoder().encode(raw).length : saved.bytes,
      ),
      id,
      ...(recoveryId && { title: 'Recovered draft' }),
    },
    body: recoveryId ? raw : saved.body,
  };
}

async function recoveryRecords(storage: LegacyStorage, now: number): Promise<ChartRecord[]> {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key?.startsWith(RECOVERY_PREFIX)) keys.push(key);
  }
  const copies: ChartRecord[] = [];
  for (const key of keys.sort()) {
    const raw = storage.getItem(key);
    if (raw === null) continue;
    const suffix = key.slice(RECOVERY_PREFIX.length);
    const copy = draftRecord(raw, now, `legacy-recovery-${suffix}`);
    // Recovery suffixes contain dots, which cannot appear in a chart route.
    if (copy.meta.status === 'ok')
      copy.meta.id = `legacy-recovery-${(await draftDigest(key)).slice(0, 48)}`;
    copies.push(copy);
  }
  return copies;
}

function matchesLegacyRecord(stored: ChartRecord, record: ChartRecord): boolean {
  const { meta } = stored;
  return (
    stored.body === record.body &&
    meta.id === record.meta.id &&
    meta.title === record.meta.title &&
    meta.typeLabel === record.meta.typeLabel &&
    meta.bytes === record.meta.bytes &&
    meta.status === record.meta.status &&
    meta.statusReason === record.meta.statusReason &&
    meta.formatVersion === record.meta.formatVersion
  );
}

function markerCoversDraft(marker: LibraryMarker, digest: string | null): boolean {
  return marker.migratedDraft !== undefined && (digest === null || marker.migratedDraft === digest);
}

async function copyLegacyRecord(
  store: ChartStore,
  record: ChartRecord,
  migrationComplete: () => boolean,
): Promise<'inserted' | 'retained' | 'mismatch'> {
  const { id } = record.meta;
  const existing = await store.get(id);
  // Another boot can mark migration complete and purge the tombstone while the read is pending.
  if (migrationComplete()) return 'retained';
  if (existing) return matchesLegacyRecord(existing, record) ? 'retained' : 'mismatch';

  let inserted = true;
  try {
    await store.put(record, { expectedRevision: null });
  } catch (error) {
    if (!(error instanceof StaleWriteError) || error.current === null) throw error;
    inserted = false;
  }
  const stored = await store.get(id);
  if (!inserted && migrationComplete()) return 'retained';
  if (!stored || !matchesLegacyRecord(stored, record)) return 'mismatch';
  return inserted ? 'inserted' : 'retained';
}

/** What a migration did: the ids it copied, and the problem that stopped it with the error behind it. */
export interface LegacyMigration {
  migrated: string[];
  /** A sentence for the log, or null when migration finished. */
  problem: string | null;
  /** The error that caused `problem`, when an error did; absent for a copy that failed verification. */
  cause?: unknown;
}

/** Copies legacy draft bytes to deterministic chart IDs before marking migration complete. */
export async function migrateLegacyDraft(
  store: ChartStore,
  storage: LegacyStorage,
  now: number,
): Promise<LegacyMigration> {
  const migrated: string[] = [];
  let problem: string | null = null;
  let cause: unknown;
  try {
    const raw = storage.getItem(DRAFT_KEY);
    const digest = raw === null ? null : await draftDigest(raw);
    const migrationComplete = () => markerCoversDraft(readLibraryMarker(storage), digest);
    if (migrationComplete()) return { migrated, problem: null };

    const records = await recoveryRecords(storage, now);
    if (raw !== null) records.unshift(draftRecord(raw, now));
    if (records.length === 0) return { migrated, problem: null };
    for (const record of records) {
      const copy = await copyLegacyRecord(store, record, migrationComplete);
      const { id } = record.meta;
      if (copy === 'inserted') migrated.push(id);
      if (copy === 'mismatch') {
        problem ??= `${MIGRATION_FAILED} Could not verify the saved copy of ${id}. The original draft is unchanged.`;
      }
    }

    const latest = readLibraryMarker(storage);
    if (!problem && !markerCoversDraft(latest, digest)) {
      storage.setItem(LIBRARY_MARKER_KEY, JSON.stringify({ ...latest, migratedDraft: digest }));
    }
  } catch (error) {
    if (problem === null) {
      const detail = error instanceof Error ? ` ${error.message}` : '';
      problem = `${MIGRATION_FAILED}${detail}`;
      cause = error;
    }
  }
  return cause === undefined ? { migrated, problem } : { migrated, problem, cause };
}
