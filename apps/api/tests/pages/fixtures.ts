/** Real accounts router fixtures and complete expected HTML for each form state. */
import { afterEach, expect } from 'bun:test';
import { runInNewContext } from 'node:vm';
import type { Role } from '../../src/accounts/types';
import { accountPages } from '../../src/pages';
import { PAGE_CSS } from '../../src/pages/styles';
import { accountsDeps, setUp } from '../helpers/accounts';

/** Disables setup after its fields have been captured for the native POST. */
const SETUP_SCRIPT = `<script>document.querySelector('form').addEventListener('formdata', function () {
  this.setAttribute('aria-busy', 'true');
  for (const control of this.querySelectorAll('input, button')) control.disabled = true;
  document.getElementById('creating').hidden = false;
});</script>`;

/** Keeps a chart link in the tab, reporting whether the browser let it. */
export const HOLD_LINK = `const linkKey = 'openstudio:link-after-sign-in';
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

/** Enables sign-in when the server's bounded wait expires. */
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

/** Holds a chart link or carries any other hash, then counts down a wait. */
const SIGN_IN_SCRIPT = `<script>${HOLD_LINK}
${START_COUNTDOWN}
function carryHash(hash) {
  for (const id of ['next', 'organization-next']) {
    const field = document.getElementById(id);
    if (field) field.value = hash;
  }
}
const isLink = location.hash.startsWith('#/open?');
if (isLink && holdLink(location.hash)) location.replace("/");
else {
  if (location.hash) carryHash(isLink ? '#/open' : location.hash);
  const next = document.getElementById('next');
  if (next) showLinkMessage(next.value === '' || next.value === '#/');
  startCountdown();
}</script>`;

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

/** The session-storage key the editor reads a held link from. */
export const HELD = 'openstudio:link-after-sign-in';

/** What both sign-in pages announce when the editor will open a held link. */
export const LINK_MESSAGE = 'Sign in to open the chart from your link.';

/** A tab's session storage. A refusal throws when reached, or only when written, as a full one does. */
export function tabStorage(refuses?: 'access' | 'write') {
  const items = new Map<string, string>();
  const refuse = (when: 'access' | 'write') => {
    if (refuses === 'access' || refuses === when) throw new Error('Storage refused.');
  };
  return {
    items,
    getItem(key: string) {
      refuse('access');
      return items.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      refuse('write');
      items.set(key, value);
    },
    removeItem(key: string) {
      refuse('access');
      items.delete(key);
    },
  };
}

/** Runs a delivered page's inline scripts at `hash` and reports what they did to the page. */
export function runPageScripts(
  html: string,
  hash: string,
  sessionStorage: ReturnType<typeof tabStorage> = tabStorage(),
) {
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .join('\n');
  const fields: Record<string, { value: string }> = {};
  for (const [, id, value] of html.matchAll(/<input id="([\w-]*next)"[^>]* value="([^"]*)">/g))
    if (id) fields[id] = { value: value ?? '' };
  const form = { action: html.match(/<form method="post" action="([^"]*)">/)?.[1] };
  const linkStatus = { textContent: '' };
  const opened: string[] = [];
  const location = { hash, replace: (url: string) => opened.push(url) };
  const hashListeners: (() => void)[] = [];
  runInNewContext(script, {
    document: {
      getElementById: (id: string) => (id === 'link-status' ? linkStatus : (fields[id] ?? null)),
      querySelector: () => form,
    },
    location,
    sessionStorage,
    addEventListener: (_type: 'hashchange', listener: () => void) => hashListeners.push(listener),
  });
  return {
    next: Object.fromEntries(Object.entries(fields).map(([id, field]) => [id, field.value])),
    held: Object.fromEntries(sessionStorage.items),
    opened,
    linkStatus,
    form,
    changeHash(next: string) {
      location.hash = next;
      for (const listener of hashListeners) listener();
    },
  };
}

/** Captures the full page body and its common privacy headers. */
export async function expectPage(response: Response, status: number, html: string) {
  const body = await response.text();
  expect([...body.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((match) => match[1])).toEqual([
    PAGE_CSS,
  ]);
  expect(
    body.match(/<link[^>]+rel=["']stylesheet["']|(?:\/assets\/|@openstudio\/|\/src\/)/g) ?? [],
  ).toEqual([]);
  expect({
    status: response.status,
    type: response.headers.get('content-type'),
    cache: response.headers.get('cache-control'),
    referrer: response.headers.get('referrer-policy'),
    cookie: response.headers.get('set-cookie'),
    location: response.headers.get('location'),
    body,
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
function html(title: string, content: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>${PAGE_CSS}</style></head><body><header><span class="brand"><svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 0h12v2H4zM14 2h2v10h-2z"/><path fill="var(--brand-bar)" d="M0 4h5v5H0z"/><circle fill="var(--brand-point)" cx="9.5" cy="6.5" r="2.5"/><path fill="var(--brand-arc)" d="M0 11a5 5 0 0 1 5 5H0z"/><path fill="var(--brand-area)" d="M7 16l5-5v5z"/></svg>OpenStudio</span></header><main><h1>${title}</h1>${content}</main></body></html>`;
}

/** Expected field refusal and retained text for one complete page. */
export interface ExpectedState {
  field?: string;
  message?: string;
  values?: Record<string, string>;
  workspace?: string;
  host?: string;
  retryAfterSeconds?: number;
}

/** A literal expected form control, including its complete accessible refusal. */
function input(
  name: string,
  label: string,
  config: {
    type: string;
    autocomplete: string;
    value?: string;
    help?: string;
    describedBy?: string;
  },
  state: ExpectedState,
) {
  const message = state.field === name ? state.message : undefined;
  const descriptions = [
    config.describedBy,
    config.help ? `${name}-help` : '',
    message ? `${name}-error` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `<div class="field"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${config.type}" autocomplete="${config.autocomplete}" value="${config.value ?? ''}"${name === 'code' ? ' spellcheck="false"' : ''} required${descriptions ? ` aria-describedby="${descriptions}"` : ''}${message ? ' aria-invalid="true"' : ''}>${message ? `<p class="error" id="${name}-error" role="alert">${message}</p>` : ''}${config.help ? `<p class="help" id="${name}-help">${config.help}</p>` : ''}</div>`;
}

/** Expected complete setup form. Values passed here are literal escaped HTML. */
export function setupHtml(state: ExpectedState = {}) {
  const values = state.values ?? {};
  return html(
    'Set up this server',
    `<p class="lede">Create the first admin account. Until you do, this server shows only this page and its API answers that setup is needed.</p>${alert(state)}<form method="post" action="/setup">${input('code', 'Setup code', { type: 'text', autocomplete: 'off', value: values.code, help: 'The server printed it in its log when it started. It is also in <code>.openstudio/setup-code</code> in the data folder.' }, state)}<hr>${input('name', 'Your name', { type: 'text', autocomplete: 'name', value: values.name }, state)}${input('email', 'Email', { type: 'email', autocomplete: 'email', value: values.email }, state)}${input('password', 'Password', { type: 'password', autocomplete: 'new-password', help: 'At least 12 characters.' }, state)}<hr>${input('workspace', 'Workspace name', { type: 'text', autocomplete: 'organization', value: values.workspace, help: 'Shown on the sign-in page and in the library.' }, state)}<div class="actions"><button type="submit">Create admin account</button><span class="action-status" id="creating" role="status" hidden><span class="working" aria-hidden="true"><i></i><i></i><i></i></span>Creating your account</span></div></form>${SETUP_SCRIPT}`,
  );
}

/** Expected complete sign-in form, including its only script. */
export function signInHtml(state: ExpectedState = {}) {
  const values = state.values ?? {};
  return html(
    `Sign in to ${state.workspace ?? 'Metro Desk'}`,
    `<div class="lede"><p>OpenStudio on ${state.host ?? 'studio.example.org'}</p><p id="link-status" aria-live="polite"></p></div>${alert(state)}<form method="post" action="/sign-in">${input('email', 'Email', { type: 'email', autocomplete: 'email', value: values.email, describedBy: 'link-status' }, state)}${input('password', 'Password', { type: 'password', autocomplete: 'current-password' }, state)}<input id="next" name="next" type="hidden" value="${values.next ?? ''}"><div class="actions"><button type="submit">Sign in</button>${state.retryAfterSeconds !== undefined ? `<span class="action-status" id="countdown" data-retry-after="${state.retryAfterSeconds}" role="status"></span>` : ''}</div></form><p class="help footer">Forgot your password? Ask an admin for a reset link.</p>${SIGN_IN_SCRIPT}`,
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
    `<p class="lede">${invitation.inviter ?? 'Ada'} invited <span class="identity">${email}</span> to OpenStudio on ${state.host ?? 'studio.example.org'}, as ${invitation.role === 'admin' ? 'an admin' : 'a member'}.</p>${alert(state)}<form method="post" action="/invite/${code}">${input('name', 'Your name', { type: 'text', autocomplete: 'name', value: state.values?.name }, state)}${input('password', 'Password', { type: 'password', autocomplete: 'new-password', help: `At least 12 characters. You sign in with ${email} and this password.` }, state)}<div class="actions"><button type="submit">Create account</button></div></form>`,
  );
}

/** Expected complete live password reset form. */
export function resetHtml(code: string, state: ExpectedState = {}) {
  return html(
    'Choose a new password',
    `<p class="lede">For ada@example.org on ${state.workspace ?? 'Metro Desk'}. You were signed out everywhere when this link was made.</p>${alert(state)}<form method="post" action="/reset/${code}">${input('password', 'New password', { type: 'password', autocomplete: 'new-password', help: 'At least 12 characters.' }, state)}<div class="actions"><button type="submit">Save password and sign in</button></div></form>`,
  );
}

/** Expected complete unusable-link page. */
export function unusableHtml(kind: 'invite' | 'reset', message = '') {
  return html(
    `This ${kind} link can&#39;t be used`,
    `${alert({ message })}<p class="lede">It was already used, or it expired. ${kind === 'invite' ? 'Invite links work once, for 7 days.' : 'Reset links work once, for 1 hour.'}</p><div class="notice"><p class="notice-title">Ask an admin for a new link</p><p>Admins of Metro Desk can create one under Admin, Members.</p></div><p>Already have an account? <a href="/sign-in">Sign in</a></p>`,
  );
}

/** Expected form-wide refusal when there is no field-specific message. */
function alert(state: ExpectedState) {
  if (!state.message || state.field) return '';
  const titles = [
    'Wrong email or password',
    'Too many attempts',
    'Too many attempts from this network',
  ];
  const title = titles.find((value) => state.message?.startsWith(`${value}. `));
  const message = title ? state.message.slice(title.length + 2) : '';
  const warning =
    '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM222.93,203.8a8.5,8.5,0,0,1-7.48,4.2H40.55a8.5,8.5,0,0,1-7.48-4.2,7.59,7.59,0,0,1,0-7.72L120.52,44.21a8.75,8.75,0,0,1,15,0l87.45,151.87A7.59,7.59,0,0,1,222.93,203.8ZM120,144V104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,180Z"/></svg>';
  return `<div class="notice notice-danger" role="alert"><p class="notice-title">${warning}${title ?? state.message}</p>${title ? `<p>${message}</p>` : ''}</div>`;
}

/** The network budget's exact refusal. */
export const NETWORK = 'Too many attempts from this network. Wait a few minutes and try again.';
