/** Serializes OpenData replacements and deletions across tabs sharing the vault. */
import type { IDBPDatabase } from 'idb';
import type { EncryptedKey, KeyDatabase } from './vault';
import { KEYS_STORE } from './vault-names';

/** The checks a pending authorization supplies to the vault. */
export interface KeyAttempt {
  startedAt: number;
  current(): boolean;
}

/** Replaces the remembered key, or deletes it for a tab-only connection.
 * @throws DOMException when IndexedDB cannot complete the transaction.
 */
export async function replaceOpenDataRecord(
  db: IDBPDatabase<KeyDatabase>,
  record: EncryptedKey | undefined,
  attempt: KeyAttempt,
  newerInTab: () => boolean,
) {
  const transaction = db.transaction(KEYS_STORE, 'readwrite');
  async function write() {
    const stored = await transaction.store.get('opendata');
    if (!attempt.current()) return 'canceled' as const;
    if (
      newerInTab() ||
      (stored?.connectedAt !== undefined && stored.connectedAt > attempt.startedAt)
    )
      return 'newer' as const;
    const connectedAt = Date.now();
    if (record) await transaction.store.put({ ...record, connectedAt });
    else await transaction.store.delete('opendata');
    return connectedAt;
  }
  const [, outcome] = await Promise.all([transaction.done, write()]);
  return outcome;
}
