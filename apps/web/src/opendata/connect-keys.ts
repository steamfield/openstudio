/**
 * The vault calls the OpenData connect hook makes. The hook imports this module on demand, so the
 * vault and its errors stay out of the chunks a chart or `#/new` loads before the author connects.
 */
import type { KeyAttempt } from '../assistant/keys/open-data-write';
import {
  AlreadyConnectedError,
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

/** Keeps a current connection, falling back to this tab if automatic remembering fails.
 * @throws KeyStorageError for invalid input or a refused explicit remember choice.
 * @throws DOMException if encryption fails or the attempt was canceled.
 */
export async function keepConnectedKey(
  key: string,
  email: string,
  attempt: KeyAttempt,
  remember?: boolean,
): Promise<{ kept: OpenDataKeyLine; refusal?: KeyStorageError; notice?: string }> {
  const save = (persist: boolean) => keepOpenDataKey(key, { remember: persist, email, attempt });
  try {
    try {
      return { kept: await save(remember ?? rememberAllowed(location.hostname)) };
    } catch (cause) {
      if (!(cause instanceof KeyStorageError) || remember !== undefined) throw cause;
      return { kept: await save(false), refusal: cause };
    }
  } catch (cause) {
    if (!(cause instanceof AlreadyConnectedError)) throw cause;
    const kept = await getOpenDataKey();
    if (!kept) throw new KeyStorageError('OpenData could not connect. Try again.', { cause });
    return { kept, notice: cause.message };
  }
}

/** The stored OpenData key, or null when there is none. */
export const readConnectedKey = getOpenDataKey;

/** Forgets the stored OpenData key. */
export const forgetConnectedKey = forgetOpenDataKey;
