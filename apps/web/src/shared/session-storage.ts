/** Reads optional tab state in browsers that may deny access to session storage. */
export function readSessionItem(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
    return null;
  }
}
