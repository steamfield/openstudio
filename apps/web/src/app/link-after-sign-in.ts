/** Puts a chart link held while someone signed in back in the address. */

/**
 * The session-storage key the sign-in pages hold a link under. Their scripts, in
 * `apps/api/src/pages/scripts.ts`, repeat it because the server imports nothing from the editor.
 */
export const LINK_AFTER_SIGN_IN = 'openstudio:link-after-sign-in';

const LINK_START = '#/open?';

/**
 * The hashes signing in lands on when it has no other destination. A bare `#` reads as empty.
 * `#/open` is a destination: it says the link was lost, so an earlier link must not take its place.
 */
const NO_DESTINATION = ['', '#/'];

/**
 * Takes a held link and puts it in `target`'s address, when the page has no other destination.
 * Call it before the first render: it announces no hash change. A held link is used once or dropped.
 */
export function resumeLinkAfterSignIn(target: Window): void {
  const link = takeHeldLink(target);
  if (!link?.startsWith(LINK_START) || !NO_DESTINATION.includes(target.location.hash)) return;
  target.history.replaceState(target.history.state, '', link);
}

/** Removes and returns the held link. Null when there is none or the browser refuses storage. */
function takeHeldLink(target: Window): string | null {
  try {
    const link = target.sessionStorage.getItem(LINK_AFTER_SIGN_IN);
    target.sessionStorage.removeItem(LINK_AFTER_SIGN_IN);
    return link;
  } catch (cause) {
    console.warn('Could not read a chart link held for sign-in.', cause);
    return null;
  }
}
