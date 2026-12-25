/** Puts a chart link held while someone signed in back in the address. */

/** The session-storage key the sign-in pages hold a link under. */
export const LINK_AFTER_SIGN_IN = 'openstudio:link-after-sign-in';

/** Takes a held link and puts it in `target`'s address, when the page has no other destination. */
export function resumeLinkAfterSignIn(_target: Window): void {
  throw new Error('not implemented');
}
