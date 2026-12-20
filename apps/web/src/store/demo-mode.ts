/** Only the assembled demo opts in. A stale hint on another installation has no effect. */
export function demoEnabled(): boolean {
  return (
    globalThis.document?.querySelector<HTMLMetaElement>('meta[name="openstudio-demo"]')?.content ===
    '/app/'
  );
}

/** An account hint is never a credential. A fresh session response is required. */
export function memberHint() {
  try {
    return demoEnabled() && localStorage.getItem('openstudio:member') === '1';
  } catch {
    return false;
  }
}

/** The session is already closed. An inaccessible hint can be discarded on the next load. */
export function forgetMember() {
  try {
    localStorage.removeItem('openstudio:member');
  } catch (error) {
    console.warn('Could not clear the sign-in hint.', error);
  }
}

/** Never turn arbitrary local storage into a navigation target. */
export function rememberedRequest(): string | null {
  if (!demoEnabled()) return null;
  try {
    const path = localStorage.getItem('openstudio:access-request');
    return path && /^\/request\/[a-zA-Z0-9_-]{22}$/.test(path) ? path : null;
  } catch {
    return null;
  }
}
