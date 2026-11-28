import type { ChartStore } from '../store/types';

/** Storage operations used to read legacy drafts and record migration progress. */
export type LegacyStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'>;

/** Copies the old saved draft and recovery copies into the library. */
export async function migrateLegacyDraft(
  _store: ChartStore,
  _storage: LegacyStorage,
  _now: number,
): Promise<{ migrated: string[]; problem: string | null }> {
  throw new Error('not implemented: migrateLegacyDraft');
}
