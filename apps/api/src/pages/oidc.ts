/**
 * The two organization sign-in pages: the POST that sends the browser to the provider, and the
 * callback that checks the provider's answer, signs the member in and lands them on a same-origin
 * page. Every refusal shows the sign-in page with a fixed sentence, so nothing the provider sent
 * is shown back, and while passwords are on their form stays one step away.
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
import {
  CALLBACK_PATH,
  type OidcSettings,
  organizationOnly,
  signInSettings,
} from '../accounts/oidc/settings';
import {
  attemptCookie,
  attemptCookieName,
  clearedAttemptCookie,
  createSignInAttempts,
} from '../accounts/oidc/state';
import { findMember } from '../accounts/users';
import { recordRequest } from '../audit';
import { chartLanding, type Fields, signInPage } from './credentials';
import { landingPage } from './landing';

/** Why an organization sign-in failed, as the audit trail records it. */
type FailureReason =
  | 'organization_off'
  | 'provider_unavailable'
  | 'provider_rejected'
  | 'email_unverified'
  | 'no_account'
  | 'linked_elsewhere';

/** A refusal the sign-in page shows in place of a session. */
interface Refusal {
  /** Left out when it isn't a sign-in this server started, which the audit trail skips. */
  reason?: FailureReason;
  /** The provider's or network's error code, recorded for the operator and never shown. */
  code?: string;
  status: ContentfulStatusCode;
  title: string;
  message: string;
  /** Also suggests the password form, on a server that has one. */
  offersPassword?: true;
}

const PASSWORD_INSTEAD = 'Sign in with your email and password instead.';
const REFUSALS = {
  off: {
    reason: 'organization_off',
    status: 403,
    title: 'Organization sign-in is off',
    message: '',
    offersPassword: true,
  },
  unavailable: {
    reason: 'provider_unavailable',
    status: 503,
    title: "Your organization's sign-in isn't responding",
    message: 'Try again in a few minutes.',
    offersPassword: true,
  },
  expired: {
    status: 400,
    title: 'This sign-in attempt expired',
    message: 'Start again from this page, in the same browser.',
  },
  rejected: {
    reason: 'provider_rejected',
    status: 401,
    title: "Your organization's sign-in didn't go through",
    message: 'Start again from this page.',
    offersPassword: true,
  },
  unverified: {
    reason: 'email_unverified',
    status: 403,
    title: "Your organization hasn't verified your email",
    message: 'Ask your organization to verify it, then try again.',
  },
  stranger: {
    reason: 'no_account',
    status: 403,
    title: 'No account here matches your organization sign-in',
    message: 'Ask an admin of this workspace to invite you.',
  },
  'linked-elsewhere': {
    reason: 'linked_elsewhere',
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
      if ('status' in url) return refuse(c, deps, url, landing);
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
      // Anyone can open this address with no sign-in under way, so that leaves no audit line.
      if (!state || !attempt) {
        const refusal = settings ? REFUSALS.expired : { ...REFUSALS.off, reason: undefined };
        return refuse(c, deps, refusal);
      }
      if (!settings) return refuse(c, deps, REFUSALS.off, attempt.landing);
      const callbackUrl = new URL(`${CALLBACK_PATH}${new URL(c.req.url).search}`, deps.site.origin);
      const member = await memberFor(c, deps, {
        provider: providers(settings),
        callbackUrl,
        checks: { state, ...attempt },
      });
      if ('status' in member) return refuse(c, deps, member, attempt.landing);
      for (const cookie of member.headers.getSetCookie())
        c.header('Set-Cookie', cookie, { append: true });
      return landingPage(c, deps, attempt.landing);
    },
  };
}

/** Records an organization sign-in that didn't start a session, with fixed words and codes only. */
function recordOrganizationFailure(
  c: Context,
  deps: AccountsDeps,
  { reason, code }: { reason: FailureReason; code?: string },
): void {
  recordRequest(deps, c, {
    action: 'sign_in_failed',
    actor: null,
    detail: { method: 'organization', reason, ...(code ? { code } : {}) },
  });
}

/**
 * Verifies the provider's answer, finds or creates its member and starts their session, recording
 * each as it commits.
 * @throws Database and authentication errors, and unexpected provider errors.
 */
async function memberFor(
  c: Context,
  deps: AccountsDeps,
  answer: {
    provider: OidcProvider;
    callbackUrl: URL;
    checks: Parameters<OidcProvider['verify']>[1];
  },
): Promise<{ headers: Headers } | Refusal> {
  const { provider, callbackUrl, checks } = answer;
  const identity = await verifiedIdentity(provider, callbackUrl, checks);
  if ('status' in identity) return identity;
  // The exchange took a round trip; an admin may have turned sign-in off meanwhile.
  if (!enabledSettings(deps)) return REFUSALS.off;
  const match = matchMember(deps.db, identity, {
    clock: deps.clock,
    allowedDomains: deps.oidc?.allowedDomains ?? [],
  });
  if (match.kind !== 'member') return refusalFor(match);
  if (match.joined)
    recordRequest(deps, c, {
      action: 'member_joined',
      actor: findMember(deps.db, match.userId),
      detail: { how: match.joined },
    });
  const session = await deps.sessions.startSession(match.userId);
  if (!session) return REFUSALS.stranger;
  recordRequest(deps, c, {
    action: 'sign_in',
    actor: session.member,
    detail: { method: 'organization' },
  });
  return session;
}

/**
 * The configured provider when an admin turned on this exact registration, otherwise null.
 * @throws Database errors when the setting cannot be read.
 */
function enabledSettings(deps: AccountsDeps): OidcSettings | null {
  return deps.oidc && signInSettings(deps).enabled ? deps.oidc : null;
}

/** Keeps one discovered provider, replacing it when the settings it was built from change. */
function providerCache(): (settings: OidcSettings) => OidcProvider {
  let current: { key: string; provider: OidcProvider } | null = null;
  return (settings) => {
    const { issuer, clientId, clientSecret, trustEmail } = settings;
    const key = JSON.stringify([issuer, clientId, clientSecret, trustEmail]);
    if (current?.key !== key) current = { key, provider: createOidcProvider(settings) };
    return current.provider;
  };
}

/** Where the provider sends the browser back; the same URL the admin page shows. */
function redirectUri(deps: AccountsDeps): string {
  return deps.site.origin + CALLBACK_PATH;
}

/**
 * The provider's authorization URL, or the refusal when the provider is unavailable.
 * @throws Errors other than {@link OidcUnavailableError}.
 */
async function authorizationUrl(
  provider: OidcProvider,
  redirect: string,
  checks: Parameters<OidcProvider['authorizationUrl']>[1],
): Promise<URL | Refusal> {
  try {
    return await provider.authorizationUrl(redirect, checks);
  } catch (error) {
    if (error instanceof OidcUnavailableError) return { ...REFUSALS.unavailable, code: error.code };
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
    if (error instanceof OidcUnavailableError) return { ...REFUSALS.unavailable, code: error.code };
    if (error instanceof OidcRejectedError) return { ...REFUSALS.rejected, code: error.code };
    throw error;
  }
}

/** The refusal for a provider identity that matched no member. */
function refusalFor(match: Exclude<MemberMatch, { kind: 'member' }>): Refusal {
  return REFUSALS[match.kind];
}

/**
 * Records a refused sign-in and shows the sign-in page with its fixed sentence.
 * @throws Database errors when the page details cannot be read.
 */
function refuse(c: Context, deps: AccountsDeps, refusal: Refusal, landing = '/'): Response {
  const { reason, code } = refusal;
  if (reason) recordOrganizationFailure(c, deps, { reason, code });
  const suggestion = refusal.offersPassword && !organizationOnly(deps) ? PASSWORD_INSTEAD : '';
  const message = [refusal.message, suggestion].filter(Boolean).join(' ');
  return signInPage(c, deps, {
    issue: { title: refusal.title, message },
    status: refusal.status,
    values: { next: landing.slice(1) },
  });
}
