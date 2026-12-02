/** Exposes key presence to contextual entry points without loading or decrypting keys. */

import { PROVIDER_IDS } from '@openstudio/assistant/provider-id';
import { useSyncExternalStore } from 'react';
import { KEYS_DATABASE, KEYS_STORE } from './keys/vault-names';

const listeners = new Set<() => void>();
let sessionKeyHeld = false;
let rememberedKeyHeld = false;
let readGeneration = 0;

/**
 * Whether a model-provider key is remembered. Reads record names only, so the OpenData key's record
 * doesn't count; aborting a new database leaves schema creation to the vault.
 */
function rememberedKeyPresent(): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(KEYS_DATABASE);
    let absent = false;
    request.onupgradeneeded = () => {
      absent = true;
      request.transaction?.abort();
    };
    request.onerror = () => {
      if (absent) resolve(false);
      else reject(request.error);
    };
    request.onsuccess = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(KEYS_STORE)) {
        database.close();
        reject(new Error('The assistant key store is missing.'));
        return;
      }
      const transaction = database.transaction(KEYS_STORE);
      const names = transaction.objectStore(KEYS_STORE).getAllKeys();
      transaction.oncomplete = () => {
        database.close();
        resolve(names.result.some((name) => PROVIDER_IDS.some((provider) => provider === name)));
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    };
  });
}

function notify(): void {
  for (const listener of listeners) listener();
}

async function refreshRememberedKey(): Promise<void> {
  const generation = ++readGeneration;
  try {
    const present = await rememberedKeyPresent();
    if (generation !== readGeneration) return;
    rememberedKeyHeld = present;
    notify();
  } catch (cause) {
    // Contextual shortcuts are optional; the explicit Assistant button remains usable.
    console.error('Could not check for a remembered assistant key.', cause);
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) void refreshRememberedKey();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    rememberedKeyHeld = false;
    readGeneration += 1;
  };
}

function keyPresent(): boolean {
  return sessionKeyHeld || rememberedKeyHeld;
}

/** Records this tab's session-key state and rechecks remembered records after connect or forget. */
export function announceKeyChange(held: boolean): void {
  sessionKeyHeld = held;
  notify();
  void refreshRememberedKey();
}

/** Returns whether a remembered record or an announced session key permits contextual entry points. */
export function useKeyPresent(): boolean {
  return useSyncExternalStore(subscribe, keyPresent, () => false);
}
