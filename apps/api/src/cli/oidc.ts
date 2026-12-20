/** Only an operator can supply a discovery URL and credentials. */

import type { OidcSettings } from '../accounts/oidc/settings';
import type { PublicSite } from '../public-url';

/** Plain HTTP is only for a local server paired with a local development issuer. */
export function oidcSettings(
  env: Record<string, string | undefined>,
  site: PublicSite,
): OidcSettings | string | undefined {
  const issuer = env.OPENSTUDIO_OIDC_ISSUER;
  const clientId = env.OPENSTUDIO_OIDC_CLIENT_ID;
  const clientSecret = env.OPENSTUDIO_OIDC_CLIENT_SECRET;
  if (!issuer && !clientId && !clientSecret) return undefined;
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
  return { issuer, clientId, clientSecret };
}
