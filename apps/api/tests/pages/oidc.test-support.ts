/** A server with organization sign-in on, a browser's walk through it, and its refusals. */
import { afterEach, expect } from 'bun:test';
import { type OidcSettings, setSignInEnabled } from '../../src/accounts/oidc/settings';
import { pages } from './fixtures';
import { type ProviderIdentity, type ProviderOptions, startProvider } from './oidc-provider';

/** The client registration every test provider expects. */
export const CLIENT = { clientId: 'studio', clientSecret: 'client-secret-value' };
/** The fixture's admin, as the provider describes her in a complete ID token. */
export const ADA = { sub: 'ada-subject', email: 'ada@example.org', email_verified: true };

const providers: { stop(): void }[] = [];
afterEach(() => {
  for (const provider of providers.splice(0)) provider.stop();
});

/** An accounts server with organization sign-in turned on against a fresh provider. */
export async function organization(
  options: {
    secure?: boolean;
    provider?: Partial<ProviderOptions>;
    settings?: Partial<OidcSettings>;
  } = {},
) {
  const f = await pages({ secure: options.secure ?? false });
  const provider = startProvider({ ...CLIENT, ...options.provider });
  providers.push(provider);
  f.deps.oidc = { issuer: provider.issuer, ...CLIENT, ...options.settings };
  // The operator's setting turns it on by itself, and then the admin's switch is refused.
  if (!options.settings?.only) setSignInEnabled(f.deps, true);
  return { ...f, provider };
}
/** A server with organization sign-in on, and its provider. */
export type Organization = Awaited<ReturnType<typeof organization>>;

/** Presses "Sign in with your organization" and returns the redirect and attempt cookie. */
export async function begin(o: Organization, next?: string) {
  const response = await o.post('/sign-in/oidc', next === undefined ? {} : { next });
  expect(response.status).toBe(303);
  const [line] = response.headers.getSetCookie();
  return { location: response.headers.get('location') ?? '', cookie: line?.split(';')[0] ?? '' };
}

/** Loads a callback URL the way the browser would after the provider redirects it. */
export function callback(o: Organization, url: string, cookie?: string) {
  return o.app.request(url, { headers: cookie ? { cookie } : {} });
}

/** Runs one whole attempt for `identity` with this browser's cookie. */
export async function signInAs(o: Organization, identity: ProviderIdentity, next?: string) {
  const { location, cookie } = await begin(o, next);
  return callback(o, await o.provider.authorize(location, identity), cookie);
}

/** The refusal a sign-in page shows, the cookies it sets, and whether passwords still work. */
export async function refusal(response: Response) {
  const body = await response.text();
  const notice = body.match(
    /<div class="notice notice-danger" role="alert"><p class="notice-title"><svg[\s\S]*?<\/svg>([^<]*)<\/p><p>([^<]*)<\/p><\/div>/,
  );
  return {
    status: response.status,
    title: notice?.[1],
    message: notice?.[2],
    cookies: response.headers.getSetCookie(),
    passwordForm: body.includes('<form method="post" action="/sign-in">'),
    organizationForm: body.includes('<form method="post" action="/sign-in/oidc">'),
  };
}

/** What the session service makes of a response's cookies. */
export async function sessionFrom(o: Organization, response: Response) {
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  return { cookie, signedIn: await o.deps.sessions.resolve(new Headers({ cookie })) };
}

const CLEARED = 'openstudio_oidc=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax';
/** The sentence a refusal ends with while passwords are on. */
export const PASSWORD_INSTEAD = 'Sign in with your email and password instead.';
/** The refusal for an attempt that is unknown, used or too old. */
export const EXPIRED = {
  status: 400,
  title: 'This sign-in attempt expired',
  message: 'Start again from this page, in the same browser.',
  cookies: [CLEARED],
  passwordForm: true,
  organizationForm: true,
};
/** The refusal for a provider answer that fails its checks. */
export const REJECTED = {
  ...EXPIRED,
  status: 401,
  title: 'Your organization&#39;s sign-in didn&#39;t go through',
  message: `Start again from this page. ${PASSWORD_INSTEAD}`,
};
/** The refusal for an email nobody vouches for. */
export const UNVERIFIED = {
  ...EXPIRED,
  status: 403,
  title: 'Your organization hasn&#39;t verified your email',
  message: 'Ask your organization to verify it, then try again.',
};
/** The refusal for someone with no account and no way to get one. */
export const STRANGER = {
  ...EXPIRED,
  status: 403,
  title: 'No account here matches your organization sign-in',
  message: 'Ask an admin of this workspace to invite you.',
};
/** The refusal while an admin has organization sign-in off. */
export const OFF = {
  ...EXPIRED,
  status: 403,
  title: 'Organization sign-in is off',
  message: PASSWORD_INSTEAD,
  organizationForm: false,
};
/** The refusal when the provider can't be reached or answers with a failure. */
export const UNAVAILABLE = {
  ...EXPIRED,
  status: 503,
  title: 'Your organization&#39;s sign-in isn&#39;t responding',
  message: `Try again in a few minutes. ${PASSWORD_INSTEAD}`,
};
