/** Setup and password sign-in pages, including session cookies and safe chart redirects. */
import type { Context } from 'hono';
import type { AccountsDeps } from '../accounts/deps';
import { AccountInputError } from '../accounts/input';
import { completeSetup, SetupCodeError, SetupDoneError, workspaceName } from '../accounts/setup';
import { document, escapeHtml, type FormState, field, formMessage } from './document';

/** The string fields read at the form boundary; missing fields are empty strings. */
export type Fields = Record<string, string>;

/** Shows the first admin's setup form, never echoing its password or setup code.
 * @throws Database errors when the workspace cannot be read.
 */
export function setupPage(c: Context, deps: AccountsDeps, state: FormState = {}): Response {
  const { values = {}, issue, status = 200 } = state;
  const workspace = workspaceName(deps.db);
  return document(c, deps, workspace ? `Set up ${workspace}` : 'Set up OpenStudio', {
    content: `${formMessage(issue)}<form method="post" action="/setup">${field('code', 'Setup code', { type: 'password', autocomplete: 'off', value: '' }, issue)}<p>The setup code is in the server log and in .openstudio/setup-code.</p>${field('name', 'Your name', { type: 'text', autocomplete: 'name', value: values.name }, issue)}${field('email', 'Email', { type: 'email', autocomplete: 'email', value: values.email }, issue)}${field('password', 'Password', { type: 'password', autocomplete: 'new-password', value: '' }, issue)}<p>At least 12 characters.</p>${field('workspace', 'Workspace name', { type: 'text', autocomplete: 'organization', value: values.workspace }, issue)}<button type="submit">Create workspace</button></form>`,
    status,
  });
}

/** Shows password sign-in, with one script that preserves a chart link's hash.
 * @throws Database errors when the workspace cannot be read.
 */
export function signInPage(c: Context, deps: AccountsDeps, state: FormState = {}): Response {
  const { values = {}, issue, status = 200 } = state;
  const workspace = workspaceName(deps.db) ?? 'OpenStudio';
  return document(c, deps, `Sign in to ${workspace}`, {
    content: `${formMessage(issue)}<form method="post" action="/sign-in">${field('email', 'Email', { type: 'email', autocomplete: 'email', value: values.email }, issue)}${field('password', 'Password', { type: 'password', autocomplete: 'current-password', value: '' }, issue)}<input id="next" name="next" type="hidden" value="${escapeHtml(values.next ?? '')}"><button type="submit">Sign in</button></form><p>Forgot your password? Ask an admin for a reset link.</p><script>if (location.hash) document.getElementById('next').value = location.hash;</script>`,
    status,
  });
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
      return setupPage(c, deps, {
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
    return signInPage(c, deps, {
      values,
      issue: {
        message: 'Wrong email or password. Check both and try again.',
      },
      status: 401,
    });
  }
  if (result.kind === 'wait') {
    c.header('Retry-After', String(result.retryAfterSeconds));
    return signInPage(c, deps, {
      values,
      issue: {
        message: `Too many attempts. Wait ${result.retryAfterSeconds} seconds, then try again. Each wrong password for this email adds to the wait.`,
      },
      status: 429,
    });
  }
  for (const cookie of result.headers.getSetCookie())
    c.header('Set-Cookie', cookie, { append: true });
  const next = values.next ?? '';
  const hashPath = next.startsWith('#/') && !next.slice(1).includes('#');
  const hasControl = Array.from(next).some(
    (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  );
  return c.redirect(hashPath && !hasControl ? `/${next}` : '/', 303);
}
