/** Keeps session keys in memory and encrypts remembered provider keys in their own database. */

import { PROVIDER_IDS, type ProviderId } from '@openstudio/assistant/provider-id';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

/** Describes a connected provider without exposing its key. */
export interface KeyLine {
  provider: ProviderId;
  label: string;
  remembered: boolean;
  baseUrl?: string;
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

const DATABASE_NAME = 'openstudio-keys';
const ENCRYPTION_KEY_ID = 'aes-gcm';
const IV_BYTES = 12;
const sessionKeys = new Map<ProviderId, KeptKey>();

function validateProvider(provider: ProviderId): void {
  if (!PROVIDER_IDS.some((supported) => supported === provider)) {
    throw new TypeError('Choose a supported assistant provider.');
  }
}

/** Returns a masked label containing only the key's last four characters. */
export function keyLabel(key: string): string {
  return `••••${key.slice(-4)}`;
}

/** Returns whether the hostname permits remembering keys outside a shared GitHub Pages origin. */
export function rememberAllowed(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host !== 'github.io' && !host.endsWith('.github.io');
}

async function withDatabase<T>(use: (db: IDBPDatabase<KeyDatabase>) => Promise<T>): Promise<T> {
  const db = await openDB<KeyDatabase>(DATABASE_NAME, 1, {
    upgrade(database) {
      database.createObjectStore('keys', { keyPath: 'provider' });
      database.createObjectStore('crypto');
    },
  });
  try {
    return await use(db);
  } finally {
    db.close();
  }
}

async function encryptionKey(db: IDBPDatabase<KeyDatabase>): Promise<CryptoKey> {
  const existing = await db.get('crypto', ENCRYPTION_KEY_ID);
  if (existing) return existing;
  const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  // Crypto work cannot keep an IndexedDB transaction alive. Recheck after generation so
  // simultaneous first remembers in different tabs share the same stored key.
  const transaction = db.transaction('crypto', 'readwrite');
  const stored = await transaction.store.get(ENCRYPTION_KEY_ID);
  if (!stored) await transaction.store.put(generated, ENCRYPTION_KEY_ID);
  await transaction.done;
  return stored ?? generated;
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

async function readRememberedKey(
  db: IDBPDatabase<KeyDatabase>,
  provider: ProviderId,
): Promise<KeptKey | null> {
  const record = await db.get('keys', provider);
  if (!record) return null;
  const storedKey = await db.get('crypto', ENCRYPTION_KEY_ID);
  let key: string;
  try {
    key = await decryptKey(record, storedKey);
  } catch (error) {
    await db.delete('keys', provider);
    console.error('A remembered assistant key could not be decrypted and was removed.', error);
    return null;
  }
  return {
    provider,
    label: record.label,
    remembered: true,
    ...(record.baseUrl === undefined ? {} : { baseUrl: record.baseUrl }),
    key,
  };
}

/**
 * Returns the tab's key or decrypts its remembered key, or null when neither is available.
 * Undecryptable records are removed and logged once without their contents.
 * @throws TypeError When the provider is unsupported.
 * @throws DOMException When IndexedDB cannot read or remove a record.
 */
export async function getKey(provider: ProviderId): Promise<KeptKey | null> {
  validateProvider(provider);
  const session = sessionKeys.get(provider);
  if (session) return { ...session };
  return withDatabase((db) => readRememberedKey(db, provider));
}

/**
 * Replaces a provider's key in this tab or encrypts it for this device.
 * A tab-only replacement removes any previously remembered key.
 * @throws TypeError When the provider is unsupported or the key is empty or not text.
 * @throws DOMException When IndexedDB or WebCrypto cannot store the key.
 */
export async function keepKey(
  provider: ProviderId,
  key: string,
  options: { remember: boolean; baseUrl?: string },
): Promise<KeyLine> {
  validateProvider(provider);
  if (typeof key !== 'string' || key.trim() === '') {
    throw new TypeError('Enter an API key before connecting.');
  }
  const line: KeyLine = {
    provider,
    label: keyLabel(key),
    remembered: options.remember,
    ...(options.baseUrl === undefined ? {} : { baseUrl: options.baseUrl }),
  };
  await withDatabase(async (db) => {
    if (!options.remember) return db.delete('keys', provider);
    const storedKey = await encryptionKey(db);
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      storedKey,
      new TextEncoder().encode(key),
    );
    const { remembered: _remembered, ...identity } = line;
    await db.put('keys', { ...identity, iv, ciphertext });
  });
  if (options.remember) sessionKeys.delete(provider);
  else sessionKeys.set(provider, { ...line, key });
  return line;
}

/**
 * Removes both the tab's key and the provider's remembered record.
 * @throws TypeError When the provider is unsupported.
 * @throws DOMException When IndexedDB cannot remove the record.
 */
export async function forgetKey(provider: ProviderId): Promise<void> {
  validateProvider(provider);
  await withDatabase((db) => db.delete('keys', provider));
  sessionKeys.delete(provider);
}

/**
 * Lists connected providers in display order with masked labels and no key text.
 * @throws DOMException When IndexedDB cannot read or remove a record.
 */
export async function keyLines(): Promise<KeyLine[]> {
  const keys = await Promise.all(PROVIDER_IDS.map(getKey));
  return keys.flatMap((kept) => {
    if (!kept) return [];
    const { key: _key, ...line } = kept;
    return [line];
  });
}
