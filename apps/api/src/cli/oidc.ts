/** Only an operator can supply a discovery URL and credentials. */

import type { OidcSettings } from '../accounts/oidc/settings';
import type { PublicSite } from '../public-url';

type Environment = Record<string, string | undefined>;

const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** Plain HTTP is only for a local server paired with a local development issuer. */
export function oidcSettings(
  env: Environment,
  site: PublicSite,
): OidcSettings | string | undefined {
  const issuer = env.OPENSTUDIO_OIDC_ISSUER;
  const clientId = env.OPENSTUDIO_OIDC_CLIENT_ID;
  const clientSecret = env.OPENSTUDIO_OIDC_CLIENT_SECRET;
  const policy = signInPolicy(env);
  if (typeof policy === 'string') return policy;
  if (!issuer && !clientId && !clientSecret)
    return Object.keys(policy).length
      ? 'Set OPENSTUDIO_OIDC_ISSUER, OPENSTUDIO_OIDC_CLIENT_ID and OPENSTUDIO_OIDC_CLIENT_SECRET to use the other organization sign-in settings.'
      : undefined;
  if (!issuer || !clientId?.trim() || !clientSecret?.trim())
    return 'Set OPENSTUDIO_OIDC_ISSUER, OPENSTUDIO_OIDC_CLIENT_ID and OPENSTUDIO_OIDC_CLIENT_SECRET together.';
  const url = URL.parse(issuer);
  const loopback = (host: string) => ['localhost', '127.0.0.1'].includes(host);
  if (
    !url ||
    url.username ||
    url.password ||
    /[?#\\\s]/.test(issuer) ||
    (url.protocol !== 'https:' &&
      !(
        url.protocol === 'http:' &&
        loopback(url.hostname) &&
        loopback(new URL(site.origin).hostname)
      ))
  )
    return 'Set OPENSTUDIO_OIDC_ISSUER to the HTTPS issuer without credentials, query or fragment.';
  if (isSharedMicrosoftIssuer(url))
    return 'Set OPENSTUDIO_OIDC_ISSUER to https://login.microsoftonline.com/<tenant ID>/v2.0 with your own tenant ID. common, organizations and consumers let in accounts from outside your organization.';
  return { issuer, clientId, clientSecret, ...policy };
}

/**
 * Whether Microsoft would accept accounts from any tenant. Another tenant's administrator can give
 * an account any email address, including an admin's here.
 */
function isSharedMicrosoftIssuer(url: URL): boolean {
  return (
    url.hostname === 'login.microsoftonline.com' &&
    /^\/(common|organizations|consumers)(\/|$)/i.test(url.pathname)
  );
}

/** Who the provider may let in, or the sentence that refuses the settings. */
function signInPolicy(
  env: Environment,
): Pick<OidcSettings, 'trustEmail' | 'allowedDomains' | 'only'> | string {
  const trust = env.OPENSTUDIO_OIDC_TRUST_EMAIL || '0';
  if (trust !== '0' && trust !== '1') return 'Set OPENSTUDIO_OIDC_TRUST_EMAIL to 1 or 0.';
  const only = env.OPENSTUDIO_OIDC_ONLY || '0';
  if (only !== '0' && only !== '1') return 'Set OPENSTUDIO_OIDC_ONLY to 1 or 0.';
  const domains = env.OPENSTUDIO_OIDC_ALLOWED_DOMAINS?.split(',').map((domain) =>
    domain.trim().toLowerCase(),
  );
  const listed = domains?.some(Boolean) ? domains : undefined;
  if (listed?.some((domain) => !DOMAIN.test(domain)))
    return 'Set OPENSTUDIO_OIDC_ALLOWED_DOMAINS to email domains separated by commas, such as example.org,news.example.org.';
  return {
    ...(trust === '1' ? { trustEmail: true } : {}),
    ...(listed ? { allowedDomains: [...new Set(listed)] } : {}),
    ...(only === '1' ? { only: true } : {}),
  };
}
