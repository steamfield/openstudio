/** Setup and password sign-in pages, including session cookies and safe chart redirects. */
import type { Context } from 'hono';
import type { AccountsDeps } from '../accounts/deps';
import { AccountInputError, checkEmail } from '../accounts/input';
import { organizationOnly, PASSWORDS_OFF, signInSettings } from '../accounts/oidc/settings';
import { completeSetup, SetupCodeError, SetupDoneError, workspaceName } from '../accounts/setup';
import { recordRequest } from '../audit';
import { document, escapeHtml, type FormState, field, formMessage } from './document';
import { landingPage } from './landing';
import { SETUP_SCRIPT, signInScript } from './scripts';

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

/** Shows password sign-in, with organization sign-in below it while that is turned on, or
 * organization sign-in alone when passwords are off. One script keeps the address's hash, or the
 * chart in a link, for after signing in.
 * @throws Database errors when the workspace or sign-in settings cannot be read.
 */
export function signInPage(c: Context, deps: AccountsDeps, state: FormState = {}): Response {
  const { values = {}, issue, status = 200 } = state;
  const workspace = workspaceName(deps.db) ?? 'OpenStudio';
  const organization = organizationForm(values.next ?? '');
  const forms = organizationOnly(deps)
    ? organization
    : `${passwordForm(state)}${organizationEnabled(deps) ? `<hr>${organization}` : ''}<p class="help footer">Forgot your password? Ask an admin for a reset link.</p>`;
  return document(c, `Sign in to ${workspace}`, {
    content: `<div class="lede"><p>OpenStudio on ${escapeHtml(deps.site.host)}</p><p id="link-status" aria-live="polite"></p></div>${formMessage(issue)}${forms}${signInScript(deps.site.editorPath ?? '/')}`,
    status,
  });
}

/** Refuses a password form on the sign-in page, which offers the organization instead.
 * @throws Database errors when the workspace cannot be read.
 */
export function passwordsOffPage(c: Context, deps: AccountsDeps, values: Fields = {}): Response {
  return signInPage(c, deps, { values, issue: { message: PASSWORDS_OFF }, status: 403 });
}

/** The email and password form, with a countdown while the email has to wait. */
function passwordForm({ values = {}, issue, retryAfterSeconds }: FormState): string {
  return `<form method="post" action="/sign-in">${field('email', 'Email', { type: 'email', autocomplete: 'email', value: values.email, describedBy: 'link-status' }, issue)}${field('password', 'Password', { type: 'password', autocomplete: 'current-password', value: '' }, issue)}<input id="next" name="next" type="hidden" value="${escapeHtml(values.next ?? '')}"><div class="actions"><button type="submit">Sign in</button>${retryAfterSeconds !== undefined ? `<span class="action-status" id="countdown" data-retry-after="${retryAfterSeconds}" role="status"></span>` : ''}</div></form>`;
}

/** Whether people can sign in with the configured provider.
 * @throws Database errors when the setting cannot be read.
 */
function organizationEnabled(deps: AccountsDeps): boolean {
  return deps.oidc !== undefined && signInSettings(deps).enabled;
}

/** The organization sign-in form.
 * @param next - The chart hash to open after signing in, or empty for the library.
 */
export function organizationForm(next: string): string {
  return `<form method="post" action="/sign-in/oidc"><input id="organization-next" name="next" type="hidden" value="${escapeHtml(next)}"><div class="actions"><button type="submit">Sign in with your organization</button></div></form>`;
}

/** Completes setup and signs in the new admin, or reports a typed field refusal. Refused while
 * passwords are off.
 * @throws Authentication, database, hashing and filesystem errors that prevent setup or sign-in.
 */
export async function postSetup(c: Context, deps: AccountsDeps, values: Fields): Promise<Response> {
  if (organizationOnly(deps)) return passwordsOffPage(c, deps);
  try {
    const admin = await completeSetup(
      { db: deps.db, auth: deps.auth, file: deps.setupFile },
      {
        code: values.code,
        name: values.name,
        email: values.email,
        password: values.password,
        workspace: values.workspace,
      },
    );
    recordRequest(deps, c, { action: 'setup', actor: admin });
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

/** Signs in with the submitted credentials, forwarding all session cookies. Refused while passwords
 * are off, before the credentials are checked.
 * @throws Authentication, database and hashing errors other than credential mismatches.
 */
export async function passwordSignIn(
  c: Context,
  deps: AccountsDeps,
  values: Fields,
): Promise<Response> {
  const { email } = values;
  if (organizationOnly(deps)) {
    recordPasswordFailure(c, deps, { reason: 'passwords_off', email });
    return passwordsOffPage(c, deps, values);
  }
  const result = await deps.sessions.signIn({
    email: (values.email ?? '').trim(),
    password: values.password ?? '',
  });
  if (result.kind === 'mismatch') {
    recordPasswordFailure(c, deps, { reason: 'wrong_credentials', email });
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
  if (result.kind === 'wait') {
    recordPasswordFailure(c, deps, { reason: 'rate_limited', email });
    return waitPage(c, deps, values, result.retryAfterSeconds);
  }
  recordRequest(deps, c, {
    action: 'sign_in',
    actor: result.member,
    detail: { method: 'password' },
  });
  for (const cookie of result.headers.getSetCookie())
    c.header('Set-Cookie', cookie, { append: true });
  const landing = chartLanding(values.next ?? '');
  return deps.site.editorPath ? landingPage(c, deps, landing) : c.redirect(landing, 303);
}

/** Records a refused password sign-in, with the typed email when it is one. */
function recordPasswordFailure(
  c: Context,
  deps: AccountsDeps,
  failure: {
    reason: 'wrong_credentials' | 'rate_limited' | 'passwords_off';
    email: string | undefined;
  },
): void {
  const email = typedAddress(failure.email);
  recordRequest(deps, c, {
    action: 'sign_in_failed',
    actor: null,
    detail: { method: 'password', reason: failure.reason, ...(email ? { email } : {}) },
  });
}

/** The typed email, or undefined for anything else, since people type passwords into this field. */
function typedAddress(text: string | undefined): string | undefined {
  try {
    return checkEmail(text ?? '');
  } catch (error) {
    if (error instanceof AccountInputError) return undefined;
    throw error;
  }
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
