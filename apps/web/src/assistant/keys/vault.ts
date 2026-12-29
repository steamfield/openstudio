/**
 * Keeps session keys in memory and encrypts remembered keys in their own database: one record per
 * model provider, plus one for the author's OpenData key, which is never listed as a provider.
 */

import { PROVIDER_IDS, type ProviderId } from '@openstudio/assistant/provider-id';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { type KeyAttempt, replaceOpenDataRecord } from './open-data-write';
import { KEYS_DATABASE, KEYS_STORE, rememberAllowed } from './vault-names';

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

/** The record id of the OpenData key; outside `PROVIDER_IDS`, so `keyLines()` and `getKey` never reach it. */
const OPENDATA_RECORD = 'opendata';

/** The record id of a stored key: a model provider, or the OpenData key. */
type StoredKeyId = ProviderId | typeof OPENDATA_RECORD;

/** The encrypted payload and metadata kept for a remembered key. */
export interface EncryptedKey {
  connectedAt?: number;
  provider: StoredKeyId;
  label: string;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
  baseUrl?: string;
  email?: string;
}

/** The IndexedDB stores shared by the key readers and writers. */
export interface KeyDatabase extends DBSchema {
  keys: { key: StoredKeyId; value: EncryptedKey };
  crypto: { key: string; value: CryptoKey };
}

const ENCRYPTION_KEY_ID = 'aes-gcm';
const IV_BYTES = 12;
const MINIMUM_LABEL_LENGTH = 12;
const STORAGE_UNAVAILABLE =
  'This browser can’t remember keys here. Keep the key for this tab only.';
const SHARED_ORIGIN = 'This address is shared with other sites, so keys can’t be remembered here.';
/** The format shared by pasted keys and consent responses. */
export const OPENDATA_KEY_FORMAT = /^od_live_[A-Za-z0-9]{32}$/;
const NOT_AN_OPENDATA_KEY = 'That doesn’t look like an OpenData key. It starts with od_live_.';
const sessionKeys = new Map<ProviderId, KeptKey>();
let sessionOpenDataKey: { kept: KeptOpenDataKey; connectedAt: number } | null = null;

function isProviderId(id: string): id is ProviderId {
  return PROVIDER_IDS.some((supported) => supported === id);
}

function validateProvider(provider: ProviderId): void {
  if (!isProviderId(provider)) {
    throw new KeyStorageError('Choose a supported assistant provider.');
  }
}

/** @throws KeyStorageError When `remember` is asked for on a shared origin. */
function checkRememberAllowed(options: { remember: boolean; hostname?: string }): void {
  if (options.remember && !rememberAllowed(options.hostname ?? location.hostname)) {
    throw new KeyStorageError(SHARED_ORIGIN);
  }
}

/** Masks short keys completely and reveals only the last four characters of longer keys. */
export function keyLabel(key: string): string {
  return key.length < MINIMUM_LABEL_LENGTH ? '••••' : `••••${key.slice(-4)}`;
}

/** Whether this origin can remember keys. */
export { rememberAllowed } from './vault-names';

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

/** The remembered record under `id` with its decrypted key, or null when there is none or it won't decrypt. */
async function readRememberedKey(
  db: IDBPDatabase<KeyDatabase>,
  id: StoredKeyId,
): Promise<{ record: EncryptedKey; key: string } | null> {
  const record = await accessStorage(() => db.get(KEYS_STORE, id));
  if (!record) return null;
  const storedKey = await accessStorage(() => db.get('crypto', ENCRYPTION_KEY_ID));
  let key: string;
  try {
    key = await decryptKey(record, storedKey);
  } catch (error) {
    if (await deleteFailedRecord(db, record)) {
      const kind = record.provider === OPENDATA_RECORD ? 'OpenData' : 'assistant';
      console.error(`A remembered ${kind} key could not be decrypted and was removed.`, error);
    }
    return null;
  }
  return { record, key };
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
  const remembered = await optionalStorage(
    () => withDatabase((db) => readRememberedKey(db, provider)),
    null,
  );
  return (
    remembered && { ...lineFor({ ...remembered.record, provider }, true), key: remembered.key }
  );
}

async function encryptKey(
  db: IDBPDatabase<KeyDatabase>,
  identity: Pick<EncryptedKey, 'provider' | 'label' | 'baseUrl' | 'email'>,
  key: string,
): Promise<EncryptedKey> {
  const storedKey = await encryptionKey(db);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    storedKey,
    new TextEncoder().encode(key),
  );
  return { ...identity, iv, ciphertext };
}

function deleteRememberedKey(id: StoredKeyId): Promise<void> {
  return withDatabase((db) => accessStorage(() => db.delete(KEYS_STORE, id)));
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
  checkRememberAllowed(options);
  const line = lineFor(
    { provider, label: trimmed ? keyLabel(trimmed) : '', baseUrl: options.baseUrl },
    options.remember,
  );
  if (options.remember) {
    const { remembered: _remembered, ...identity } = line;
    await withDatabase(async (db) => {
      const encrypted = await encryptKey(db, identity, trimmed);
      await accessStorage(() => db.put(KEYS_STORE, encrypted));
    });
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
  const lines = new Map<ProviderId, KeyLine>();
  for (const record of remembered) {
    const { provider } = record;
    if (isProviderId(provider)) lines.set(provider, lineFor({ ...record, provider }, true));
  }
  for (const kept of sessionKeys.values()) lines.set(kept.provider, lineFor(kept, false));
  return PROVIDER_IDS.flatMap((provider) => {
    const line = lines.get(provider);
    return line ? [line] : [];
  });
}

/** Describes the kept OpenData key without exposing it. */
export interface OpenDataKeyLine {
  email?: string;
  label: string;
  remembered: boolean;
}

/** The kept OpenData key, for a request to OpenData. */
type KeptOpenDataKey = OpenDataKeyLine & { key: string };

/** A more recent connection already owns the vault slot. */
export class AlreadyConnectedError extends Error {
  override name = 'AlreadyConnectedError';
  constructor() {
    super('OpenData is already connected.');
  }
}

async function writeOpenDataKey(key: string, line: OpenDataKeyLine, attempt: KeyAttempt) {
  const newerInTab = () =>
    sessionOpenDataKey !== null && sessionOpenDataKey.connectedAt > attempt.startedAt;
  const replace = () =>
    withDatabase(async (db) => {
      const record = line.remembered
        ? await encryptKey(
            db,
            { provider: OPENDATA_RECORD, label: line.label, email: line.email },
            key,
          )
        : undefined;
      return accessStorage(() => replaceOpenDataRecord(db, record, attempt, newerInTab));
    });
  const outcome = line.remembered ? await replace() : await optionalStorage(replace, Date.now());
  if (outcome === 'canceled' || !attempt.current())
    throw new DOMException('Canceled', 'AbortError');
  if (outcome === 'newer' || newerInTab()) throw new AlreadyConnectedError();
  sessionOpenDataKey = line.remembered ? null : { kept: { ...line, key }, connectedAt: outcome };
}

/**
 * Keeps the author's OpenData key for this tab, or remembers it encrypted on this device.
 * It's stored apart from provider keys and never listed by `keyLines()`.
 * @throws AlreadyConnectedError when another connection finished after this one started.
 * @throws DOMException (AbortError) when the attempt ended before the write.
 * @throws KeyStorageError When the key isn't an OpenData key, the origin is shared, or remembering is unavailable.
 * @throws DOMException When WebCrypto cannot encrypt the key.
 */
export async function keepOpenDataKey(
  key: string,
  options: { remember: boolean; hostname?: string; email?: string; attempt?: KeyAttempt },
): Promise<OpenDataKeyLine> {
  const trimmed = typeof key === 'string' ? key.trim() : '';
  if (!OPENDATA_KEY_FORMAT.test(trimmed)) throw new KeyStorageError(NOT_AN_OPENDATA_KEY);
  checkRememberAllowed(options);
  const line = {
    label: keyLabel(trimmed),
    remembered: options.remember,
    ...(options.email ? { email: options.email } : {}),
  };
  const attempt = options.attempt ?? { startedAt: Date.now(), current: () => true };
  await writeOpenDataKey(trimmed, line, attempt);
  return line;
}

/**
 * Returns the tab's or the remembered OpenData key, or null when there is none.
 * An undecryptable record is removed and logged once; unavailable storage counts as no key.
 */
export async function getOpenDataKey(): Promise<KeptOpenDataKey | null> {
  if (sessionOpenDataKey) return { ...sessionOpenDataKey.kept };
  const remembered = await optionalStorage(
    () => withDatabase((db) => readRememberedKey(db, OPENDATA_RECORD)),
    null,
  );
  return (
    remembered && {
      label: remembered.record.label,
      remembered: true,
      key: remembered.key,
      ...(remembered.record.email ? { email: remembered.record.email } : {}),
    }
  );
}

/**
 * Removes the tab's and the remembered OpenData key.
 * The session entry is cleared even when persisted deletion fails.
 * @throws KeyStorageError When IndexedDB cannot remove the record.
 */
export async function forgetOpenDataKey(): Promise<void> {
  sessionOpenDataKey = null;
  await deleteRememberedKey(OPENDATA_RECORD);
}
