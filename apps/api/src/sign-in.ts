/** Shared-token sign-in pages, cookie attributes and form handling for a public site. */
import type { Context } from 'hono';
import { setCookie } from 'hono/cookie';
import { matchesToken } from './guards';
import type { Site } from './public-url';
import { type AppEnv, createRouter } from './router';
import { clientAddress, type TokenLimit } from './token-limit';

/** Names the remembered token cookie for the site's transport security. */
export function tokenCookieName(site: Site): string {
  return site.secure ? '__Host-openstudio_token' : 'openstudio_token';
}

/** Writes or clears a remembered token with the same path and security attributes. */
export function writeTokenCookie(c: Context, site: Site, token: string, clear = false): void {
  setCookie(c, tokenCookieName(site), token, {
    maxAge: clear ? 0 : 2592000,
    path: '/',
    httpOnly: true,
    secure: site.secure,
    sameSite: 'Lax',
  });
}

/** Renders the sign-in form with private caching and a same-origin form referrer. */
export function signInPage(c: Context, reason?: 'mismatch' | 'limited'): Response {
  const messages = {
    mismatch: `<p role="alert">That token doesn't match.</p>`,
    limited: '<p role="alert">Too many wrong tokens. Wait a minute and try again.</p>',
  };
  const message = reason ? messages[reason] : '';
  c.header('Referrer-Policy', 'same-origin');
  c.header('Cache-Control', 'no-store');
  return c.html(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to OpenStudio</title></head><body><main><h1>Sign in to OpenStudio</h1>${message}<form method="post" action="/sign-in"><label for="token">Token</label><input id="token" name="token" type="password" autocomplete="current-password" required autofocus><button type="submit">Sign in</button></form><p>Ask the person who runs this server for the token.</p></main></body></html>`,
    reason === 'limited' ? 429 : 401,
  );
}

function sameOriginForm(c: Context, site: Site): boolean {
  const origin = c.req.header('origin');
  return (
    origin === site.origin ||
    ((origin === undefined || origin === 'null') &&
      c.req.header('sec-fetch-site') === 'same-origin')
  );
}

/** @throws Unexpected body-reading errors; malformed forms are missing credentials. */
async function formToken(c: Context): Promise<string | undefined> {
  const type = c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/x-www-form-urlencoded' && type !== 'multipart/form-data') return;
  let form: FormData;
  try {
    form = await c.req.raw.formData();
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw new Error('Could not read the sign-in form.', { cause: error });
  }
  const token = form.get('token');
  return typeof token === 'string' ? token : undefined;
}

/** Creates the public sign-in POST; the editor guard serves unsigned GET requests. */
export function signInRoutes(options: { token: string; site: Site; limit: TokenLimit }) {
  const { token, site, limit } = options;
  const expected = Buffer.from(token);
  const app = createRouter();
  app.post('/sign-in', async (c: Context<AppEnv>) => {
    if (limit.blocked(clientAddress(c, site))) return signInPage(c, 'limited');
    if (!sameOriginForm(c, site)) return c.body(null, 403);
    if (!matchesToken(await formToken(c), expected)) {
      limit.failed(clientAddress(c, site));
      return signInPage(c, 'mismatch');
    }
    writeTokenCookie(c, site, token);
    return c.redirect(`${site.origin}/`, 303);
  });
  return app;
}
