/**
 * Accounts mode's server-rendered setup, password and organization sign-in, sign-out, invite and
 * reset endpoints, and on the demo the request-access pages.
 */
import type { Context, MiddlewareHandler } from 'hono';
import type { AccountsDeps } from '../accounts/deps';
import { CALLBACK_PATH, organizationOnly } from '../accounts/oidc/settings';
import { recordRequest } from '../audit';
import { type AppEnv, createRouter } from '../router';
import { clientAddress } from '../token-limit';
import { postRequest, postRequestInvite, requestFormPage, requestPage } from './access';
import {
  passwordSignIn,
  passwordsOffPage,
  postSetup,
  recordPasswordFailure,
  setupPage,
  signInPage,
} from './credentials';
import { linkPage, postLink } from './link-pages';
import { organizationSignIn, recordOrganizationFailure } from './oidc';

/**
 * Builds accounts pages with a shared origin check and address budget on every POST.
 * @throws Database, filesystem, authentication and body-reading errors from page handlers.
 */
export function accountPages(deps: AccountsDeps) {
  const app = createRouter();
  app.get('/_pages/fonts/*', (c) => {
    const file = c.req.path.slice('/_pages/fonts/'.length);
    const bytes = deps.pageFonts.get(file);
    if (!/^[A-Za-z0-9-]+\.woff2$/.test(file) || !bytes) return c.body(null, 404);
    c.header('Content-Type', 'font/woff2');
    c.header('Cache-Control', 'public, max-age=31536000, immutable');
    return c.body(new Uint8Array(bytes));
  });
  const boundary: MiddlewareHandler<AppEnv> = async (c, next) => {
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'same-origin');
    if (c.req.method === 'POST') {
      if (!sameOrigin(c, deps)) return c.body(null, 403);
      // Sign-out guesses nothing, so it never spends or meets the shared form budget.
      if (c.req.path !== '/sign-out' && !deps.backoff.formPosted(clientAddress(c, deps.site))) {
        await recordLimitedSignIn(c, deps);
        return limitedPage(c, deps);
      }
    }
    return next();
  };
  const organization = organizationSignIn(deps);
  const paths = ['/setup', '/sign-in', '/sign-in/oidc', CALLBACK_PATH, '/sign-out'];
  for (const path of [...paths, '/invite/:code', '/reset/:code']) {
    app.use(path, boundary);
  }
  app.get('/setup', (c) => (organizationOnly(deps) ? passwordsOffPage(c, deps) : setupPage(c)));
  app.post('/setup', async (c) => postSetup(c, deps, await formFields(c)));
  app.get('/sign-in', (c) => signInPage(c, deps));
  app.post('/sign-in', async (c) => passwordSignIn(c, deps, await formFields(c)));
  app.post('/sign-in/oidc', async (c) => organization.start(c, await formFields(c)));
  app.get(CALLBACK_PATH, (c) => organization.callback(c));
  app.post('/sign-out', async (c) => {
    const { headers, sessionId } = await deps.sessions.signOut(c.req.raw.headers);
    if (sessionId) recordRequest(deps, c, { action: 'sign_out' });
    for (const cookie of headers.getSetCookie()) c.header('Set-Cookie', cookie, { append: true });
    return c.redirect('/sign-in', 303);
  });
  for (const kind of ['invite', 'reset'] as const) {
    app.get(`/${kind}/:code`, (c) => linkPage(c, deps, { kind, code: c.req.param('code') }));
    app.post(`/${kind}/:code`, async (c) =>
      postLink(c, deps, { kind, code: c.req.param('code') }, await formFields(c)),
    );
  }
  if (deps.site.editorPath) mountRequestPages(app, deps, boundary);
  return app;
}

/** Adds the demo's request form and private request pages behind the shared form boundary.
 * @throws Database, clock and body-reading errors from the page handlers.
 */
function mountRequestPages(
  app: ReturnType<typeof createRouter>,
  deps: AccountsDeps,
  boundary: MiddlewareHandler<AppEnv>,
): void {
  for (const path of ['/request-access', '/request/:token']) app.use(path, boundary);
  app.get('/request-access', (c) => requestFormPage(c));
  app.post('/request-access', async (c) => postRequest(c, deps, await formFields(c)));
  app.get('/request/:token', (c) => requestPage(c, deps, c.req.param('token')));
  app.post('/request/:token', (c) => postRequestInvite(c, deps, c.req.param('token')));
}

/** Accepts the configured origin or same-origin fetch metadata for opaque and missing origins. */
function sameOrigin(c: Context, deps: AccountsDeps): boolean {
  const origin = c.req.header('origin');
  return (
    origin === deps.site.origin ||
    ((origin === undefined || origin === 'null') &&
      c.req.header('sec-fetch-site') === 'same-origin')
  );
}

/** Records a sign-in the network's POST budget refused; the other forms aren't sign-ins.
 * @throws Unexpected body-reading errors.
 */
async function recordLimitedSignIn(c: Context<AppEnv>, deps: AccountsDeps): Promise<void> {
  if (c.req.path === '/sign-in/oidc') recordOrganizationFailure(c, deps, 'rate_limited');
  if (c.req.path === '/sign-in')
    recordPasswordFailure(c, deps, { reason: 'rate_limited', email: (await formFields(c)).email });
}

/** Renders the addressed form when the network's POST budget is exhausted.
 * @throws Database errors when page details cannot be read.
 */
function limitedPage(c: Context<AppEnv>, deps: AccountsDeps): Response {
  const issue = {
    title: 'Too many attempts from this network',
    message: 'Wait a few minutes and try again.',
  };
  if (c.req.path === '/setup' && !organizationOnly(deps))
    return setupPage(c, { issue, status: 429 });
  if (c.req.path === '/request-access') return requestFormPage(c, { issue, status: 429 });
  if (c.req.path.startsWith('/request/'))
    return requestPage(c, deps, c.req.param('token') ?? '', { issue, status: 429 });
  for (const kind of ['invite', 'reset'] as const) {
    if (c.req.path.startsWith(`/${kind}/`))
      return linkPage(c, deps, { kind, code: c.req.param('code') ?? '' }, { issue, status: 429 });
  }
  return signInPage(c, deps, { issue, status: 429 });
}

/** Every field an account or request form posts. */
const FORM_FIELDS = [
  'code',
  'name',
  'email',
  'password',
  'workspace',
  'next',
  'organization',
  'note',
  'website',
];

/** Reads form strings, treating unsupported, malformed and file-valued fields as empty.
 * @throws Unexpected body-reading errors, with their original cause.
 */
async function formFields(c: Context): Promise<Record<string, string>> {
  const type = c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/x-www-form-urlencoded' && type !== 'multipart/form-data') return {};
  try {
    const form = await c.req.raw.formData();
    return Object.fromEntries(
      FORM_FIELDS.map((name) => {
        const value = form.get(name);
        return [name, typeof value === 'string' ? value : ''];
      }),
    );
  } catch (error) {
    if (error instanceof TypeError) return {};
    throw new Error('Could not read the account form.', { cause: error });
  }
}
