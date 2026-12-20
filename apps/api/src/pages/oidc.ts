/**
 * The two organization sign-in pages: the POST that sends the browser to the provider, and the
 * callback that checks the provider's answer, signs the member in and lands them on a same-origin
 * page. Every refusal shows the sign-in page with a fixed sentence, so the password form stays
 * one step away and nothing the provider sent is shown back.
 */
import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AccountsDeps } from '../accounts/deps';
import { type MemberMatch, matchMember } from '../accounts/oidc/identity';
import {
  createOidcProvider,
  type OidcProvider,
  OidcRejectedError,
  OidcUnavailableError,
  type VerifiedIdentity,
} from '../accounts/oidc/provider';
import { CALLBACK_PATH, type OidcSettings, signInSettings } from '../accounts/oidc/settings';
import {
  attemptCookie,
  attemptCookieName,
  clearedAttemptCookie,
  createSignInAttempts,
} from '../accounts/oidc/state';
import { chartLanding, type Fields, signInPage } from './credentials';
import { document, escapeHtml } from './document';

/** A refusal the sign-in page shows in place of a session. */
interface Refusal {
  status: ContentfulStatusCode;
  title: string;
  message: string;
}

const PASSWORD_INSTEAD = 'Sign in with your email and password instead.';
const REFUSALS = {
  off: { status: 403, title: 'Organization sign-in is off', message: PASSWORD_INSTEAD },
  unavailable: {
    status: 503,
    title: "Your organization's sign-in isn't responding",
    message: `Try again in a few minutes. ${PASSWORD_INSTEAD}`,
  },
  expired: {
    status: 400,
    title: 'This sign-in attempt expired',
    message: 'Start again from this page, in the same browser.',
  },
  rejected: {
    status: 401,
    title: "Your organization's sign-in didn't go through",
    message: `Start again from this page. ${PASSWORD_INSTEAD}`,
  },
  unverified: {
    status: 403,
    title: "Your organization hasn't verified your email",
    message: 'Ask your organization to verify it, then try again.',
  },
  stranger: {
    status: 403,
    title: 'No account here matches your organization sign-in',
    message: 'Ask an admin of this workspace to invite you.',
  },
  'linked-elsewhere': {
    status: 403,
    title: 'Your account is linked to a different organization sign-in',
    message: 'Sign in with that one, or ask an admin for help.',
  },
} satisfies Record<string, Refusal>;

/** Bytes of randomness in each state, nonce, verifier and browser binding. */
const RANDOM_BYTES = 32;

/** The organization sign-in handlers for one server, sharing its attempts and provider. */
export interface OrganizationSignIn {
  /** Starts an attempt and redirects to the provider.
   * @throws Database errors, and provider errors other than an unavailable provider.
   */
  start(c: Context, fields: Fields): Promise<Response>;
  /** Finishes an attempt and signs the member in.
   * @throws Database and authentication errors, and unexpected provider errors.
   */
  callback(c: Context): Promise<Response>;
}

/** Creates the handlers; nothing contacts the provider until a browser starts signing in. */
export function organizationSignIn(deps: AccountsDeps): OrganizationSignIn {
  const attempts = createSignInAttempts(() => deps.clock.now());
  const providers = providerCache();
  const random = () => Buffer.from(deps.clock.randomBytes(RANDOM_BYTES)).toString('base64url');
  const secure = deps.site.secure;
  return {
    async start(c, fields) {
      const landing = chartLanding(fields.next ?? '');
      const settings = enabledSettings(deps);
      if (!settings) return refuse(c, deps, REFUSALS.off, landing);
      const checks = { state: random(), nonce: random(), codeVerifier: random() };
      const url = await authorizationUrl(providers(settings), redirectUri(deps), checks);
      if (!url) return refuse(c, deps, REFUSALS.unavailable, landing);
      if (!enabledSettings(deps)) return refuse(c, deps, REFUSALS.off, landing);
      const binding = random();
      attempts.begin(checks.state, binding, {
        codeVerifier: checks.codeVerifier,
        nonce: checks.nonce,
        landing,
      });
      c.header('Set-Cookie', attemptCookie(secure, binding), { append: true });
      return c.redirect(url.href, 303);
    },
    async callback(c) {
      c.header('Set-Cookie', clearedAttemptCookie(secure), { append: true });
      const settings = enabledSettings(deps);
      const state = c.req.query('state');
      const binding = getCookie(c, attemptCookieName(secure));
      const attempt = state ? attempts.take(state, binding) : null;
      if (!settings) return refuse(c, deps, REFUSALS.off, attempt?.landing);
      if (!state || !attempt) return refuse(c, deps, REFUSALS.expired);
      const callbackUrl = new URL(`${CALLBACK_PATH}${new URL(c.req.url).search}`, deps.site.origin);
      const member = await memberFor(deps, providers(settings), callbackUrl, { state, ...attempt });
      if ('status' in member) return refuse(c, deps, member, attempt.landing);
      for (const cookie of member.headers.getSetCookie())
        c.header('Set-Cookie', cookie, { append: true });
      return landingPage(c, attempt.landing);
    },
  };
}

/**
 * Verifies the provider's answer, matches it to a member and starts their session.
 * @throws Database and authentication errors, and unexpected provider errors.
 */
async function memberFor(
  deps: AccountsDeps,
  provider: OidcProvider,
  callbackUrl: URL,
  checks: Parameters<OidcProvider['verify']>[1],
): Promise<{ headers: Headers } | Refusal> {
  const identity = await verifiedIdentity(provider, callbackUrl, checks);
  if ('status' in identity) return identity;
  // The exchange took a round trip; an admin may have turned sign-in off meanwhile.
  if (!enabledSettings(deps)) return REFUSALS.off;
  const match = matchMember(deps.db, identity);
  if (match.kind !== 'member') return refusalFor(match);
  return (await deps.sessions.startSession(match.userId)) ?? REFUSALS.stranger;
}

/**
 * The configured provider when an admin turned on this exact registration, otherwise null.
 * @throws Database errors when the setting cannot be read.
 */
function enabledSettings(deps: AccountsDeps): OidcSettings | null {
  return deps.oidc && signInSettings(deps).enabled ? deps.oidc : null;
}

/** Keeps one discovered provider, replacing it when the configured registration changes. */
function providerCache(): (settings: OidcSettings) => OidcProvider {
  let current: { key: string; provider: OidcProvider } | null = null;
  return (settings) => {
    const key = JSON.stringify([settings.issuer, settings.clientId, settings.clientSecret]);
    if (current?.key !== key) current = { key, provider: createOidcProvider(settings) };
    return current.provider;
  };
}

/** Where the provider sends the browser back; the same URL the admin page shows. */
function redirectUri(deps: AccountsDeps): string {
  return deps.site.origin + CALLBACK_PATH;
}

/**
 * The provider's authorization URL, or null when the provider is unavailable.
 * @throws Errors other than {@link OidcUnavailableError}.
 */
async function authorizationUrl(
  provider: OidcProvider,
  redirect: string,
  checks: Parameters<OidcProvider['authorizationUrl']>[1],
): Promise<URL | null> {
  try {
    return await provider.authorizationUrl(redirect, checks);
  } catch (error) {
    if (error instanceof OidcUnavailableError) return null;
    throw error;
  }
}

/**
 * The verified identity, or the refusal that replaces it.
 * @throws Errors other than the provider's typed refusals.
 */
async function verifiedIdentity(
  provider: OidcProvider,
  callbackUrl: URL,
  checks: Parameters<OidcProvider['verify']>[1],
): Promise<VerifiedIdentity | Refusal> {
  try {
    return await provider.verify(callbackUrl, checks);
  } catch (error) {
    if (error instanceof OidcUnavailableError) return REFUSALS.unavailable;
    if (error instanceof OidcRejectedError) return REFUSALS.rejected;
    throw error;
  }
}

/** The refusal for a provider identity that matched no member. */
function refusalFor(match: Exclude<MemberMatch, { kind: 'member' }>): Refusal {
  return REFUSALS[match.kind];
}

/**
 * Shows the sign-in page with a fixed refusal.
 * @throws Database errors when the page details cannot be read.
 */
function refuse(c: Context, deps: AccountsDeps, refusal: Refusal, landing = '/'): Response {
  return signInPage(c, deps, {
    issue: { title: refusal.title, message: refusal.message },
    status: refusal.status,
    values: { next: landing.slice(1) },
  });
}

/**
 * A 200 page that opens the landing path. The provider brought the browser here cross-site, so a
 * redirect would arrive without the new SameSite=Strict session cookie; a navigation started by
 * this same-origin page carries it.
 */
function landingPage(c: Context, landing: string): Response {
  return document(c, 'Signing you in', {
    content: `<p class="lede">You're signed in. <a id="continue" href="${escapeHtml(landing)}">Continue to OpenStudio</a></p><script>location.replace(document.getElementById('continue').href);</script>`,
  });
}
