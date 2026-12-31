/** Reads optional tab state in browsers that may deny access to session storage. */
export function readSessionItem(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
    return null;
  }
}

/** Remembers optional tab state, or does nothing when the browser denies storage access. */
export function writeSessionItem(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
  }
}

/** Best-effort cleanup of optional tab state when the browser denies storage access. */
export function removeSessionItem(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
  }
}
