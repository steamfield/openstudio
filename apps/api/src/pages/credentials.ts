/** Setup and password sign-in pages, including session cookies and safe chart redirects. */
import type { Context } from 'hono';
import type { AccountsDeps } from '../accounts/deps';
import { AccountInputError } from '../accounts/input';
import { signInSettings } from '../accounts/oidc/settings';
import { completeSetup, SetupCodeError, SetupDoneError, workspaceName } from '../accounts/setup';
import { document, escapeHtml, type FormState, field, formMessage } from './document';
import { landingPage } from './landing';
import { SETUP_SCRIPT, SIGN_IN_SCRIPT } from './scripts';

/** The string fields read at the form boundary; missing fields are empty strings. */
export type Fields = Record<string, string>;

/** Shows the first admin's setup form, retaining text fields and clearing the password. */
export function setupPage(c: Context, state: FormState = {}): Response {
  const { values = {}, issue, status = 200 } = state;
  return document(c, 'Set up this server', {
    content: `<p class="lede">Create the first admin account. Until you do, this server shows only this page and its API answers that setup is needed.</p>${formMessage(issue)}<form method="post" action="/setup">${field('code', 'Setup code', { type: 'text', autocomplete: 'off', value: values.code, help: 'The server printed it in its log when it started. It is also in <code>.openstudio/setup-code</code> in the data folder.' }, issue)}<hr>${field('name', 'Your name', { type: 'text', autocomplete: 'name', value: values.name }, issue)}${field('email', 'Email', { type: 'email', autocomplete: 'email', value: values.email }, issue)}${field('password', 'Password', { type: 'password', autocomplete: 'new-password', help: 'At least 12 characters.' }, issue)}<hr>${field('workspace', 'Workspace name', { type: 'text', autocomplete: 'organization', value: values.workspace, help: 'Shown on the sign-in page and in the library.' }, issue)}<div class="actions"><button type="submit">Create admin account</button><span class="action-status" id="creating" role="status" hidden><span class="working" aria-hidden="true"><i></i><i></i><i></i></span>Creating your account</span></div></form>${SETUP_SCRIPT}`,
    status,
  });
}

/** Shows password sign-in, with one script that preserves a chart link's hash, and organization
 * sign-in below it while an admin has it turned on.
 * @throws Database errors when the workspace cannot be read.
 */
export function signInPage(c: Context, deps: AccountsDeps, state: FormState = {}): Response {
  const { values = {}, issue, status = 200, retryAfterSeconds } = state;
  const workspace = workspaceName(deps.db) ?? 'OpenStudio';
  return document(c, `Sign in to ${workspace}`, {
    content: `<p class="lede">OpenStudio on ${escapeHtml(deps.site.host)}</p>${formMessage(issue)}<form method="post" action="/sign-in">${field('email', 'Email', { type: 'email', autocomplete: 'email', value: values.email }, issue)}${field('password', 'Password', { type: 'password', autocomplete: 'current-password', value: '' }, issue)}<input id="next" name="next" type="hidden" value="${escapeHtml(values.next ?? '')}"><div class="actions"><button type="submit">Sign in</button>${retryAfterSeconds !== undefined ? `<span class="action-status" id="countdown" data-retry-after="${retryAfterSeconds}" role="status"></span>` : ''}</div></form>${organizationControl(deps, values.next ?? '')}<p class="help footer">Forgot your password? Ask an admin for a reset link.</p>${SIGN_IN_SCRIPT}${organizationScript(deps)}`,
    status,
  });
}

/** Whether the configured provider is the one an admin turned on.
 * @throws Database errors when the setting cannot be read.
 */
function organizationEnabled(deps: AccountsDeps): boolean {
  return deps.oidc !== undefined && signInSettings(deps).enabled;
}

/** The organization sign-in form, carrying the same chart hash as the password form. */
function organizationControl(deps: AccountsDeps, next: string): string {
  if (!organizationEnabled(deps)) return '';
  return `<hr><form method="post" action="/sign-in/oidc"><input id="organization-next" name="next" type="hidden" value="${escapeHtml(next)}"><div class="actions"><button type="submit">Sign in with your organization</button></div></form>`;
}

/** Copies a chart link's hash into the organization form, as the password script does. */
function organizationScript(deps: AccountsDeps): string {
  if (!organizationEnabled(deps)) return '';
  return `<script>if (location.hash) document.getElementById('organization-next').value = location.hash;</script>`;
}

/** Completes setup and signs in the new admin, or reports a typed field refusal.
 * @throws Authentication, database, hashing and filesystem errors that prevent setup or sign-in.
 */
export async function postSetup(c: Context, deps: AccountsDeps, values: Fields): Promise<Response> {
  try {
    await completeSetup(
      { db: deps.db, auth: deps.auth, file: deps.setupFile },
      {
        code: values.code,
        name: values.name,
        email: values.email,
        password: values.password,
        workspace: values.workspace,
      },
    );
  } catch (error) {
    if (error instanceof SetupDoneError) return c.redirect('/sign-in', 303);
    if (error instanceof SetupCodeError || error instanceof AccountInputError) {
      return setupPage(c, {
        values,
        issue: {
          field: error instanceof SetupCodeError ? 'code' : error.field,
          message: error.message,
        },
        status: 400,
      });
    }
    throw error;
  }
  return passwordSignIn(c, deps, { email: values.email ?? '', password: values.password ?? '' });
}

/** Signs in with the submitted credentials, forwarding all session cookies.
 * @throws Authentication, database and hashing errors other than credential mismatches.
 */
export async function passwordSignIn(
  c: Context,
  deps: AccountsDeps,
  values: Fields,
): Promise<Response> {
  const result = await deps.sessions.signIn({
    email: (values.email ?? '').trim(),
    password: values.password ?? '',
  });
  if (result.kind === 'mismatch') {
    const attempt = deps.backoff.check((values.email ?? '').trim());
    const retryAfterSeconds =
      attempt.kind === 'wait' ? boundedSeconds(attempt.retryAfterSeconds) : undefined;
    if (retryAfterSeconds !== undefined) c.header('Retry-After', String(retryAfterSeconds));
    return signInPage(c, deps, {
      values,
      issue: {
        title: 'Wrong email or password',
        message: 'Check both and try again.',
      },
      status: 401,
      retryAfterSeconds,
    });
  }
  if (result.kind === 'wait') return waitPage(c, deps, values, result.retryAfterSeconds);
  for (const cookie of result.headers.getSetCookie())
    c.header('Set-Cookie', cookie, { append: true });
  const landing = chartLanding(values.next ?? '');
  return deps.site.editorPath ? landingPage(c, deps, landing) : c.redirect(landing, 303);
}

/**
 * The same-origin path to open after signing in: `/` plus a submitted chart hash such as
 * `#/charts/abc`, or plain `/` when the value is anything else.
 */
export function chartLanding(next: string): string {
  const hashPath = next.startsWith('#/') && !next.slice(1).includes('#');
  const hasControl = Array.from(next).some(
    (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  );
  return hashPath && !hasControl ? `/${next}` : '/';
}

/** Keeps a countdown finite and within the server's maximum password delay. */
function boundedSeconds(seconds: number): number {
  return Number.isFinite(seconds) ? Math.min(900, Math.max(0, Math.ceil(seconds))) : 0;
}

/** Renders the password delay with a matching header and progressive countdown.
 * @throws Database errors when the workspace cannot be read.
 */
function waitPage(c: Context, deps: AccountsDeps, values: Fields, seconds: number): Response {
  const retryAfterSeconds = boundedSeconds(seconds);
  c.header('Retry-After', String(retryAfterSeconds));
  return signInPage(c, deps, {
    values,
    issue: {
      title: 'Too many attempts',
      message: `Wait ${retryAfterSeconds} seconds, then try again. Each wrong password for this email adds to the wait.`,
    },
    status: 429,
    retryAfterSeconds,
  });
}
