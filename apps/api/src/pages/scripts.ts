/** The inline scripts of the server's own pages, which load nothing from the editor bundle. */

/** Disables setup after its fields have been captured for the native POST. */
export const SETUP_SCRIPT = `<script>document.querySelector('form').addEventListener('formdata', function () {
  this.setAttribute('aria-busy', 'true');
  for (const control of this.querySelectorAll('input, button')) control.disabled = true;
  document.getElementById('creating').hidden = false;
});</script>`;

/**
 * Holds a chart link in this tab and announces it when the editor will resume it.
 * A link holds the chart, so it must not travel in a form, a redirect or the organization sign-in
 * state. The key is the editor's `LINK_AFTER_SIGN_IN` in `apps/web/src/app/link-after-sign-in.ts`.
 * `holdLink` returns false when the browser refuses storage, and an earlier link never outlives a newer one.
 */
const HOLD_LINK = `const linkKey = 'openstudio:link-after-sign-in';
function holdLink(link) {
  try {
    sessionStorage.removeItem(linkKey);
    sessionStorage.setItem(linkKey, link);
    return true;
  } catch {
    return false;
  }
}
function hasHeldLink() {
  try {
    return sessionStorage.getItem(linkKey)?.startsWith('#/open?');
  } catch {
    return false;
  }
}
function showLinkMessage(canResume) {
  document.getElementById('link-status').textContent =
    canResume && hasHeldLink() ? 'Sign in to open the chart from your link.' : '';
}`;

/** Defines `startCountdown`, which enables sign-in when the server's bounded wait expires. */
const START_COUNTDOWN = `function startCountdown() {
  const countdown = document.getElementById('countdown');
  if (!countdown) return;
  const button = document.querySelector('button[type="submit"]');
  const seconds = Number(countdown.dataset.retryAfter);
  let remaining = Number.isFinite(seconds) ? Math.min(900, Math.max(0, Math.ceil(seconds))) : 0;
  const update = () => {
    button.disabled = remaining > 0;
    countdown.textContent = remaining > 0 ? 'Try again in ' + Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0') : '';
  };
  update();
  if (remaining > 0) {
    const timer = setInterval(() => {
      remaining -= 1;
      update();
      if (remaining === 0) clearInterval(timer);
    }, 1000);
  }
}`;

/**
 * The accounts sign-in page's script: carries the address's hash through both forms and counts down
 * a password wait. It holds a chart link instead, then opens the editor. The session cookie is
 * SameSite=Strict, so a signed-in member who followed the link from another site arrives here
 * without it; a navigation started by this page sends it. Anyone signed out comes back with no hash.
 * @param editorRoot - The path the editor opens at.
 */
export function signInScript(editorRoot: string): string {
  return `<script>${HOLD_LINK}
${START_COUNTDOWN}
function carryHash(hash) {
  for (const id of ['next', 'organization-next']) {
    const field = document.getElementById(id);
    if (field) field.value = hash;
  }
}
const isLink = location.hash.startsWith('#/open?');
if (isLink && holdLink(location.hash)) location.replace(${scriptString(editorRoot)});
else {
  if (location.hash) carryHash(isLink ? '#/open' : location.hash);
  const next = document.getElementById('next');
  if (next) showLinkMessage(next.value === '' || next.value === '#/');
  startCountdown();
}</script>`;
}

/**
 * The access token page's script. The page is served at the editor's own address and its cookie is
 * SameSite=Lax, so it only holds the link. When the browser refuses storage, the form's fragment
 * passes to the redirect after signing in, and the editor says the link has to be opened again.
 * A new hash at the same address loads no page, so the script also runs when the hash changes.
 */
export const TOKEN_SIGN_IN_SCRIPT = `<script>${HOLD_LINK}
function keepLink() {
  const { hash } = location;
  const form = document.querySelector('form');
  if (hash === '#/open') form.action = '/sign-in#/open';
  if (hash.startsWith('#/open?')) form.action = holdLink(hash) ? '/sign-in' : '/sign-in#/open';
  showLinkMessage(!form.action.endsWith('#/open'));
}
keepLink();
addEventListener('hashchange', keepLink);</script>`;

/** Writes text as a JavaScript string that cannot close the script element around it. */
function scriptString(text: string): string {
  return JSON.stringify(text).replaceAll('<', '\\u003c');
}
