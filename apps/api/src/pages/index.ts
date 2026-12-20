/**
 * Accounts mode's server-rendered setup, password and organization sign-in, sign-out, invite and
 * reset endpoints.
 */
import type { Context, MiddlewareHandler } from 'hono';
import type { AccountsDeps } from '../accounts/deps';
import { CALLBACK_PATH } from '../accounts/oidc/settings';
import { type AppEnv, createRouter } from '../router';
import { clientAddress } from '../token-limit';
import { passwordSignIn, postSetup, setupPage, signInPage } from './credentials';
import { linkPage, postLink } from './link-pages';
import { organizationSignIn } from './oidc';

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
      if (c.req.path !== '/sign-out' && !deps.backoff.formPosted(clientAddress(c, deps.site)))
        return limitedPage(c, deps);
    }
    return next();
  };
  const organization = organizationSignIn(deps);
  const paths = ['/setup', '/sign-in', '/sign-in/oidc', CALLBACK_PATH, '/sign-out'];
  for (const path of [...paths, '/invite/:code', '/reset/:code']) {
    app.use(path, boundary);
  }
  app.get('/setup', (c) => setupPage(c));
  app.post('/setup', async (c) => postSetup(c, deps, await formFields(c)));
  app.get('/sign-in', (c) => signInPage(c, deps));
  app.post('/sign-in', async (c) => passwordSignIn(c, deps, await formFields(c)));
  app.post('/sign-in/oidc', async (c) => organization.start(c, await formFields(c)));
  app.get(CALLBACK_PATH, (c) => organization.callback(c));
  app.post('/sign-out', async (c) => {
    const { headers } = await deps.sessions.signOut(c.req.raw.headers);
    for (const cookie of headers.getSetCookie()) c.header('Set-Cookie', cookie, { append: true });
    return c.redirect('/sign-in', 303);
  });
  for (const kind of ['invite', 'reset'] as const) {
    app.get(`/${kind}/:code`, (c) => linkPage(c, deps, { kind, code: c.req.param('code') }));
    app.post(`/${kind}/:code`, async (c) =>
      postLink(c, deps, { kind, code: c.req.param('code') }, await formFields(c)),
    );
  }
  return app;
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

/** Renders the addressed form when the network's POST budget is exhausted.
 * @throws Database errors when page details cannot be read.
 */
function limitedPage(c: Context<AppEnv>, deps: AccountsDeps): Response {
  const issue = {
    title: 'Too many attempts from this network',
    message: 'Wait a few minutes and try again.',
  };
  if (c.req.path === '/setup') return setupPage(c, { issue, status: 429 });
  for (const kind of ['invite', 'reset'] as const) {
    if (c.req.path.startsWith(`/${kind}/`))
      return linkPage(c, deps, { kind, code: c.req.param('code') ?? '' }, { issue, status: 429 });
  }
  return signInPage(c, deps, { issue, status: 429 });
}

/** Reads form strings, treating unsupported, malformed and file-valued fields as empty.
 * @throws Unexpected body-reading errors, with their original cause.
 */
async function formFields(c: Context): Promise<Record<string, string>> {
  const type = c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/x-www-form-urlencoded' && type !== 'multipart/form-data') return {};
  try {
    const form = await c.req.raw.formData();
    return Object.fromEntries(
      ['code', 'name', 'email', 'password', 'workspace', 'next'].map((name) => {
        const value = form.get(name);
        return [name, typeof value === 'string' ? value : ''];
      }),
    );
  } catch (error) {
    if (error instanceof TypeError) return {};
    throw new Error('Could not read the account form.', { cause: error });
  }
}
