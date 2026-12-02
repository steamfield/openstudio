/**
 * The vault calls the OpenData connect hook makes. The hook imports this module on demand, so the
 * vault and its errors stay out of the chunks a chart or `#/new` loads before the author connects.
 */
import {
  forgetOpenDataKey,
  getOpenDataKey,
  KeyStorageError,
  keepOpenDataKey,
  type OpenDataKeyLine,
  rememberAllowed,
} from '../assistant/keys/vault';

/** The message to show for an expected key storage refusal, or undefined for anything else. */
export function storageRefusal(cause: unknown): string | undefined {
  return cause instanceof KeyStorageError ? cause.message : undefined;
}

/**
 * Keeps a connected key, remembered where this origin allows it. When remembering is refused the
 * key is kept for this tab and the refusal is returned for the author to see.
 * @throws When keeping the key fails for any reason other than a storage refusal.
 */
export async function keepConnectedKey(
  key: string,
  email: string,
): Promise<{ kept: OpenDataKeyLine; refusal?: KeyStorageError }> {
  const remember = rememberAllowed(location.hostname);
  try {
    return { kept: await keepOpenDataKey(key, { remember, email }) };
  } catch (cause) {
    if (!(cause instanceof KeyStorageError)) throw cause;
    return { kept: await keepOpenDataKey(key, { remember: false, email }), refusal: cause };
  }
}

/** The stored OpenData key, or null when there is none. */
export const readConnectedKey = getOpenDataKey;

/** Forgets the stored OpenData key. */
export const forgetConnectedKey = forgetOpenDataKey;
