/** Keeps session keys in memory and encrypts remembered provider keys in their own database. */

import { PROVIDER_IDS, type ProviderId } from '@openstudio/assistant/provider-id';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { KEYS_DATABASE, KEYS_STORE } from './vault-names';

/** Describes a connected provider without exposing its key. */
export interface KeyLine {
  provider: ProviderId;
  label: string;
  remembered: boolean;
  baseUrl?: string;
}

/** Identifies an expected key refusal or unavailable browser key storage. */
export class KeyStorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'KeyStorageError';
  }
}

/** Includes the provider key for a request to that provider. */
export interface KeptKey extends KeyLine {
  key: string;
}

interface EncryptedKey {
  provider: ProviderId;
  label: string;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
  baseUrl?: string;
}

interface KeyDatabase extends DBSchema {
  keys: { key: ProviderId; value: EncryptedKey };
  crypto: { key: string; value: CryptoKey };
}

const ENCRYPTION_KEY_ID = 'aes-gcm';
const IV_BYTES = 12;
const MINIMUM_LABEL_LENGTH = 12;
const STORAGE_UNAVAILABLE =
  'This browser can’t remember keys here. Keep the key for this tab only.';
const sessionKeys = new Map<ProviderId, KeptKey>();

function validateProvider(provider: ProviderId): void {
  if (!PROVIDER_IDS.some((supported) => supported === provider)) {
    throw new KeyStorageError('Choose a supported assistant provider.');
  }
}

/** Masks short keys completely and reveals only the last four characters of longer keys. */
export function keyLabel(key: string): string {
  return key.length < MINIMUM_LABEL_LENGTH ? '••••' : `••••${key.slice(-4)}`;
}

/** Returns whether the hostname permits remembering keys outside a shared GitHub Pages origin. */
export function rememberAllowed(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host !== 'github.io' && !host.endsWith('.github.io');
}

async function accessStorage<T>(access: () => Promise<T>): Promise<T> {
  try {
    return await access();
  } catch (cause) {
    throw new KeyStorageError(STORAGE_UNAVAILABLE, { cause });
  }
}

async function optionalStorage<T>(access: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await access();
  } catch (error) {
    if (!(error instanceof KeyStorageError)) throw error;
    return fallback;
  }
}

async function withDatabase<T>(use: (db: IDBPDatabase<KeyDatabase>) => Promise<T>): Promise<T> {
  const db = await accessStorage(() =>
    openDB<KeyDatabase>(KEYS_DATABASE, 1, {
      upgrade(database) {
        database.createObjectStore(KEYS_STORE, { keyPath: 'provider' });
        database.createObjectStore('crypto');
      },
    }),
  );
  try {
    return await use(db);
  } finally {
    db.close();
  }
}

function lineFor(
  kept: Pick<KeyLine, 'provider' | 'label' | 'baseUrl'>,
  remembered: boolean,
): KeyLine {
  return {
    provider: kept.provider,
    label: kept.label,
    remembered,
    ...(kept.baseUrl === undefined ? {} : { baseUrl: kept.baseUrl }),
  };
}

async function encryptionKey(db: IDBPDatabase<KeyDatabase>): Promise<CryptoKey> {
  const existing = await accessStorage(() => db.get('crypto', ENCRYPTION_KEY_ID));
  if (existing) return existing;
  const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  // Crypto work cannot keep an IndexedDB transaction alive. Recheck after generation so
  // simultaneous first remembers in different tabs share the same stored key.
  return accessStorage(async () => {
    const transaction = db.transaction('crypto', 'readwrite');
    const chooseKey = async () => {
      const stored = await transaction.store.get(ENCRYPTION_KEY_ID);
      if (!stored) await transaction.store.put(generated, ENCRYPTION_KEY_ID);
      return stored ?? generated;
    };
    const [, chosen] = await Promise.all([transaction.done, chooseKey()]);
    return chosen;
  });
}

async function decryptKey(record: EncryptedKey, storedKey: CryptoKey | undefined): Promise<string> {
  if (!storedKey) throw new DOMException('The remembered encryption key is missing.', 'DataError');
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: record.iv },
    storedKey,
    record.ciphertext,
  );
  return new TextDecoder().decode(plaintext);
}

async function deleteFailedRecord(
  db: IDBPDatabase<KeyDatabase>,
  failed: EncryptedKey,
): Promise<boolean> {
  return accessStorage(async () => {
    const transaction = db.transaction(KEYS_STORE, 'readwrite');
    const deleteUnchanged = async () => {
      const current = await transaction.store.get(failed.provider);
      if (!current) return false;
      const currentValid = current.iv instanceof Uint8Array;
      const failedValid = failed.iv instanceof Uint8Array;
      if (currentValid !== failedValid) return false;
      if (
        currentValid &&
        failedValid &&
        (current.iv.length !== failed.iv.length ||
          !current.iv.every((byte, index) => byte === failed.iv[index]))
      )
        return false;
      await transaction.store.delete(failed.provider);
      return true;
    };
    const [, deleted] = await Promise.all([transaction.done, deleteUnchanged()]);
    return deleted;
  });
}

async function readRememberedKey(
  db: IDBPDatabase<KeyDatabase>,
  provider: ProviderId,
): Promise<KeptKey | null> {
  const record = await accessStorage(() => db.get(KEYS_STORE, provider));
  if (!record) return null;
  const storedKey = await accessStorage(() => db.get('crypto', ENCRYPTION_KEY_ID));
  let key: string;
  try {
    key = await decryptKey(record, storedKey);
  } catch (error) {
    if (await deleteFailedRecord(db, record)) {
      console.error('A remembered assistant key could not be decrypted and was removed.', error);
    }
    return null;
  }
  return { ...lineFor(record, true), key };
}

/**
 * Returns the tab's key or decrypts its remembered key, or null when neither is available.
 * Undecryptable records are removed and logged once without their contents.
 * Unavailable storage is treated as having no remembered key.
 * @throws KeyStorageError When the provider is unsupported.
 */
export async function getKey(provider: ProviderId): Promise<KeptKey | null> {
  validateProvider(provider);
  const session = sessionKeys.get(provider);
  if (session) return { ...session };
  return optionalStorage(() => withDatabase((db) => readRememberedKey(db, provider)), null);
}

async function rememberKey(kept: KeptKey): Promise<void> {
  await withDatabase(async (db) => {
    const storedKey = await encryptionKey(db);
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      storedKey,
      new TextEncoder().encode(kept.key),
    );
    const { key: _key, remembered: _remembered, ...identity } = kept;
    await accessStorage(() => db.put(KEYS_STORE, { ...identity, iv, ciphertext }));
  });
}

function deleteRememberedKey(provider: ProviderId): Promise<void> {
  return withDatabase((db) => accessStorage(() => db.delete(KEYS_STORE, provider)));
}

/**
 * Trims and replaces a provider key for this tab or remembers it encrypted on this device.
 * Custom endpoints with a nonempty base URL may connect without a key.
 * @throws KeyStorageError When input is refused, the origin is shared, or remembering is unavailable.
 * @throws DOMException When WebCrypto cannot encrypt the key.
 */
export async function keepKey(
  provider: ProviderId,
  key: string,
  options: { remember: boolean; baseUrl?: string; hostname?: string },
): Promise<KeyLine> {
  validateProvider(provider);
  if (typeof key !== 'string') throw new KeyStorageError('Enter an API key before connecting.');
  const trimmed = key.trim();
  const keyOptional =
    provider === 'custom' && typeof options.baseUrl === 'string' && options.baseUrl.trim() !== '';
  if (!trimmed && !keyOptional) throw new KeyStorageError('Enter an API key before connecting.');
  if (options.remember && !rememberAllowed(options.hostname ?? location.hostname)) {
    throw new KeyStorageError(
      'This address is shared with other sites, so keys can’t be remembered here.',
    );
  }
  const line = lineFor(
    { provider, label: trimmed ? keyLabel(trimmed) : '', baseUrl: options.baseUrl },
    options.remember,
  );
  if (options.remember) {
    await rememberKey({ ...line, key: trimmed });
    sessionKeys.delete(provider);
  } else {
    sessionKeys.set(provider, { ...line, key: trimmed });
    await optionalStorage(() => deleteRememberedKey(provider), undefined);
  }
  return line;
}

/**
 * Removes both the tab's key and the provider's remembered record.
 * The session entry is cleared even when persisted deletion fails.
 * @throws KeyStorageError When the provider is unsupported or IndexedDB cannot remove the record.
 */
export async function forgetKey(provider: ProviderId): Promise<void> {
  validateProvider(provider);
  sessionKeys.delete(provider);
  await deleteRememberedKey(provider);
}

/** Lists masked provider metadata without decrypting keys, with this tab's entries taking precedence. */
export async function keyLines(): Promise<KeyLine[]> {
  const remembered = await optionalStorage(
    () => withDatabase((db) => accessStorage(() => db.getAll(KEYS_STORE))),
    [],
  );
  const lines = new Map(remembered.map((record) => [record.provider, lineFor(record, true)]));
  for (const kept of sessionKeys.values()) lines.set(kept.provider, lineFor(kept, false));
  return PROVIDER_IDS.flatMap((provider) => {
    const line = lines.get(provider);
    return line ? [line] : [];
  });
}

/** Describes the kept OpenData key without exposing it. */
export interface OpenDataKeyLine {
  label: string;
  remembered: boolean;
}

/**
 * Keeps the author's OpenData key for this tab, or remembers it encrypted on this device.
 * It's stored apart from provider keys and never listed by `keyLines()`.
 * @throws KeyStorageError When the key isn't an OpenData key, the origin is shared, or remembering is unavailable.
 */
export async function keepOpenDataKey(
  key: string,
  options: { remember: boolean; hostname?: string },
): Promise<OpenDataKeyLine> {
  throw new Error(`not implemented: keepOpenDataKey(${key.length}, ${options.remember})`);
}

/** Returns the tab's or the remembered OpenData key, or null when there is none. */
export async function getOpenDataKey(): Promise<(OpenDataKeyLine & { key: string }) | null> {
  return null;
}

/**
 * Removes the tab's and the remembered OpenData key.
 * @throws KeyStorageError When IndexedDB cannot remove the record.
 */
export async function forgetOpenDataKey(): Promise<void> {
  throw new Error('not implemented: forgetOpenDataKey');
}
