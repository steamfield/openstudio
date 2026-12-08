/** Real accounts router fixtures and complete expected HTML for each form state. */
import { afterEach, expect } from 'bun:test';
import type { Role } from '../../src/accounts/types';
import { accountPages } from '../../src/pages';
import { accountsDeps, setUp } from '../helpers/accounts';

const opened: ReturnType<typeof accountsDeps>[] = [];
afterEach(() => {
  for (const deps of opened.splice(0)) deps.db.close();
});

/** Builds the real page router with a separately controllable accounts clock. */
export async function pages(options: { setup?: boolean; secure?: boolean } = {}) {
  let now = Date.now();
  const deps = accountsDeps({ now: () => now, secure: options.secure });
  opened.push(deps);
  const admin = options.setup === false ? null : await setUp(deps);
  const app = accountPages(deps);
  return {
    deps,
    app,
    admin,
    tick: (milliseconds: number) => {
      now += milliseconds;
    },
    get: (path: string) => app.request(`${deps.site.origin}${path}`),
    post: (
      path: string,
      values: Record<string, string> = {},
      headers: Record<string, string> = {},
    ) =>
      app.request(`${deps.site.origin}${path}`, {
        method: 'POST',
        headers: { origin: deps.site.origin, ...headers },
        body: new URLSearchParams(values),
      }),
  };
}

/** Captures the full page body and its common privacy headers. */
export async function expectPage(response: Response, status: number, html: string) {
  expect({
    status: response.status,
    type: response.headers.get('content-type'),
    cache: response.headers.get('cache-control'),
    referrer: response.headers.get('referrer-policy'),
    cookie: response.headers.get('set-cookie'),
    location: response.headers.get('location'),
    body: await response.text(),
  }).toEqual({
    status,
    type: 'text/html; charset=UTF-8',
    cache: 'no-store',
    referrer: 'same-origin',
    cookie: null,
    location: null,
    body: html,
  });
}

/** Asserts a redirect and resolves every emitted cookie against the real session service. */
export async function expectSignedIn(
  fixture: Awaited<ReturnType<typeof pages>>,
  response: Response,
  location: string,
  member: { name: string; email: string; role: Role },
) {
  expect({
    status: response.status,
    location: response.headers.get('location'),
    body: await response.text(),
    cache: response.headers.get('cache-control'),
    referrer: response.headers.get('referrer-policy'),
  }).toEqual({ status: 303, location, body: '', cache: 'no-store', referrer: 'same-origin' });
  const cookies = response.headers.getSetCookie();
  const cookie = cookies.map((line) => line.split(';')[0]).join('; ');
  const resolved = await fixture.deps.sessions.resolve(new Headers({ cookie }));
  expect(resolved?.member).toEqual({ id: expect.any(String), ...member });
  const session = cookies.find((line) =>
    line.startsWith(
      fixture.deps.site.secure ? '__Host-openstudio_session=' : 'openstudio_session=',
    ),
  );
  expect(session).toEqual(
    expect.stringMatching(
      fixture.deps.site.secure
        ? /^__Host-openstudio_session=[^;]+; Max-Age=2592000; Path=\/; HttpOnly; Secure; SameSite=Strict$/
        : /^openstudio_session=[^;]+; Max-Age=2592000; Path=\/; HttpOnly; SameSite=Strict$/,
    ),
  );
  return cookie;
}

/** The literal document shell used by the semantic accounts pages. Arguments are already escaped. */
function html(title: string, content: string, host = 'studio.example.org') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1>${content}<p>OpenStudio on ${host}</p></main></body></html>`;
}

/** Expected field refusal and retained text for one complete page. */
export interface ExpectedState {
  field?: string;
  message?: string;
  values?: Record<string, string>;
  workspace?: string;
  host?: string;
}

/** A literal expected form control, including its complete accessible refusal. */
function input(
  name: string,
  label: string,
  config: { type: string; autocomplete: string; value?: string },
  state: ExpectedState,
) {
  const message = state.field === name ? state.message : undefined;
  return `<label for="${name}">${label}</label><input id="${name}" name="${name}" type="${config.type}" autocomplete="${config.autocomplete}" value="${config.value ?? ''}" required${message ? ` aria-describedby="${name}-error" aria-invalid="true"` : ''}>${message ? `<p id="${name}-error" role="alert">${message}</p>` : ''}`;
}

/** Expected complete setup form. Values passed here are literal escaped HTML. */
export function setupHtml(state: ExpectedState = {}) {
  const values = state.values ?? {};
  return html(
    state.workspace ? `Set up ${state.workspace}` : 'Set up OpenStudio',
    `${alert(state)}<form method="post" action="/setup">${input('code', 'Setup code', { type: 'password', autocomplete: 'off' }, state)}<p>The setup code is in the server log and in .openstudio/setup-code.</p>${input('name', 'Your name', { type: 'text', autocomplete: 'name', value: values.name }, state)}${input('email', 'Email', { type: 'email', autocomplete: 'email', value: values.email }, state)}${input('password', 'Password', { type: 'password', autocomplete: 'new-password' }, state)}<p>At least 12 characters.</p>${input('workspace', 'Workspace name', { type: 'text', autocomplete: 'organization', value: values.workspace }, state)}<button type="submit">Create workspace</button></form>`,
    state.host,
  );
}

/** Expected complete sign-in form, including its only script. */
export function signInHtml(state: ExpectedState = {}) {
  const values = state.values ?? {};
  return html(
    `Sign in to ${state.workspace ?? 'Metro Desk'}`,
    `${alert(state)}<form method="post" action="/sign-in">${input('email', 'Email', { type: 'email', autocomplete: 'email', value: values.email }, state)}${input('password', 'Password', { type: 'password', autocomplete: 'current-password' }, state)}<input id="next" name="next" type="hidden" value="${values.next ?? ''}"><button type="submit">Sign in</button></form><p>Forgot your password? Ask an admin for a reset link.</p><script>if (location.hash) document.getElementById('next').value = location.hash;</script>`,
    state.host,
  );
}

/** Expected complete live invite form. */
export function inviteHtml(
  code: string,
  invitation: { email?: string; role?: Role; inviter?: string } = {},
  state: ExpectedState = {},
) {
  const email = invitation.email ?? 'dana@example.org';
  return html(
    `Join ${state.workspace ?? 'Metro Desk'}`,
    `<p>${invitation.inviter ?? 'Ada'} invited ${email} to OpenStudio on ${state.host ?? 'studio.example.org'}, as ${invitation.role === 'admin' ? 'an admin' : 'a member'}.</p>${alert(state)}<form method="post" action="/invite/${code}">${input('name', 'Your name', { type: 'text', autocomplete: 'name', value: state.values?.name }, state)}${input('password', 'Password', { type: 'password', autocomplete: 'new-password' }, state)}<p>At least 12 characters. You sign in with ${email} and this password.</p><button type="submit">Join workspace</button></form>`,
    state.host,
  );
}

/** Expected complete live password reset form. */
export function resetHtml(code: string, state: ExpectedState = {}) {
  return html(
    'Choose a new password',
    `<p>For ada@example.org on ${state.workspace ?? 'Metro Desk'}. You were signed out everywhere when this link was made.</p>${alert(state)}<form method="post" action="/reset/${code}">${input('password', 'New password', { type: 'password', autocomplete: 'new-password' }, state)}<p>At least 12 characters.</p><button type="submit">Set password</button></form>`,
    state.host,
  );
}

/** Expected complete unusable-link page. */
export function unusableHtml(kind: 'invite' | 'reset', message = '') {
  return html(
    `This ${kind} link can&#39;t be used`,
    `${message ? `<p role="alert">${message}</p>` : ''}<p>It was already used, or it expired. ${kind === 'invite' ? 'Invite links work once, for 7 days.' : 'Reset links work once, for 1 hour.'}</p><p>Ask an admin for a new link</p><a href="/sign-in">Sign in</a>`,
  );
}

/** Expected form-wide refusal when there is no field-specific message. */
function alert(state: ExpectedState) {
  return state.message && !state.field ? `<p role="alert">${state.message}</p>` : '';
}

/** The network budget's exact refusal. */
export const NETWORK = 'Too many attempts from this network. Wait a few minutes and try again.';
