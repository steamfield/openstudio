/**
 * Talks to the operator's OpenID Connect provider through openid-client: discovery on first use,
 * the authorization URL with PKCE, state and nonce, and the code exchange whose ID token must be
 * signed by the provider's keys, issued by the configured issuer and addressed to this client.
 * When that token leaves out the email or its verification, UserInfo is asked for them.
 * Plain HTTP is allowed only for a loopback issuer, and then only to that issuer's own origin.
 */
import * as client from 'openid-client';
import { needsUserInfo, type Profile, type ProfileClaims, profileFrom } from './claims';
import type { OidcSettings } from './settings';

/** Seconds allowed for each request to the provider, discovery included. */
export const PROVIDER_TIMEOUT_SECONDS = 5;

/** An error code, as opposed to a message, which could quote what the provider or browser sent. */
const FAILURE_CODE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

/**
 * The first code in an error and its causes, such as the provider's `invalid_client`,
 * openid-client's `OAUTH_TIMEOUT` or the network's `ENOTFOUND`.
 */
function failureCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  for (const key of ['error', 'code']) {
    const value: unknown = Reflect.get(error, key);
    if (typeof value === 'string' && FAILURE_CODE.test(value)) return value;
  }
  return failureCode(error.cause);
}

/** The provider could not be reached or described itself unusably. */
export class OidcUnavailableError extends Error {
  /** What went wrong, for the operator. */
  readonly code: string | undefined;
  constructor(options: { cause: unknown }) {
    super('The identity provider is unavailable.', options);
    this.name = 'OidcUnavailableError';
    this.code = failureCode(options.cause);
  }
}

/** The provider's answer failed a protocol or token check. */
export class OidcRejectedError extends Error {
  /** What went wrong, for the operator. */
  readonly code: string | undefined;
  constructor(options: { cause: unknown }) {
    super('The identity provider response was rejected.', options);
    this.name = 'OidcRejectedError';
    this.code = failureCode(options.cause);
  }
}

/** Who signed in at the provider. `emailVerified` accounts for UserInfo and the operator's trust. */
export interface VerifiedIdentity extends Profile {
  issuer: string;
  subject: string;
}

/** Values the browser's attempt holds and the callback must match. */
export interface AttemptChecks {
  state: string;
  nonce: string;
  codeVerifier: string;
}

/** One provider registration, discovered on first use and then reused. */
export interface OidcProvider {
  /**
   * Builds the URL that sends the browser to the provider.
   * @throws {OidcUnavailableError} When discovery fails or the endpoint is not allowed.
   */
  authorizationUrl(redirectUri: string, checks: AttemptChecks): Promise<URL>;
  /**
   * Exchanges the callback's code, verifies the ID token and fills its gaps from UserInfo.
   * @throws {OidcUnavailableError} When the provider cannot be reached in time.
   * @throws {OidcRejectedError} When the response or token fails any check.
   */
  verify(callbackUrl: URL, checks: AttemptChecks): Promise<VerifiedIdentity>;
}

/** Creates the provider client for `settings`, without contacting the provider yet. */
export function createOidcProvider(settings: OidcSettings): OidcProvider {
  let discovered: Promise<client.Configuration> | null = null;
  const configuration = () => {
    discovered ??= discover(settings).catch((error: unknown) => {
      discovered = null;
      throw new OidcUnavailableError({ cause: error });
    });
    return discovered;
  };
  return {
    async authorizationUrl(redirectUri, checks) {
      const config = await configuration();
      return client.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: 'openid email profile',
        response_type: 'code',
        state: checks.state,
        nonce: checks.nonce,
        code_challenge: await client.calculatePKCECodeChallenge(checks.codeVerifier),
        code_challenge_method: 'S256',
      });
    },
    async verify(callbackUrl, checks) {
      const config = await configuration();
      const tokens = await exchange(config, callbackUrl, checks);
      const claims = tokens.claims();
      if (!claims) throw new OidcRejectedError({ cause: new Error('no ID token') });
      const userInfo = needsUserInfo(claims)
        ? await fetchUserInfo(config, tokens.access_token, claims.sub)
        : null;
      return {
        issuer: claims.iss,
        subject: claims.sub,
        ...profileFrom(claims, userInfo, settings.trustEmail === true),
      };
    },
  };
}

/**
 * Fetches the provider's metadata with signature checks on and outbound URLs restricted.
 * @throws Network, timeout and metadata errors from openid-client, or {@link InsecureUrlError}.
 */
async function discover(settings: OidcSettings): Promise<client.Configuration> {
  const issuer = new URL(settings.issuer);
  const insecure = issuer.protocol === 'http:' && isLoopback(issuer.hostname);
  const execute = [client.enableNonRepudiationChecks];
  if (insecure) execute.push(client.allowInsecureRequests);
  const config = await client.discovery(
    issuer,
    settings.clientId,
    settings.clientSecret,
    undefined,
    {
      execute,
      timeout: PROVIDER_TIMEOUT_SECONDS,
      [client.customFetch]: (url, options) => {
        assertAllowed(new URL(url), issuer);
        return fetch(url, options as RequestInit);
      },
    },
  );
  const authorization = config.serverMetadata().authorization_endpoint;
  if (!authorization) throw new InsecureUrlError('no authorization endpoint');
  assertAllowed(new URL(authorization), issuer);
  return config;
}

/**
 * Runs the code grant, sorting failures into unreachable and rejected.
 * @throws {OidcUnavailableError} When the request fails to complete.
 * @throws {OidcRejectedError} When openid-client refuses the response.
 */
async function exchange(config: client.Configuration, callbackUrl: URL, checks: AttemptChecks) {
  try {
    return await client.authorizationCodeGrant(config, callbackUrl, {
      pkceCodeVerifier: checks.codeVerifier,
      expectedState: checks.state,
      expectedNonce: checks.nonce,
      idTokenExpected: true,
    });
  } catch (error) {
    if (isTransportFailure(error)) throw new OidcUnavailableError({ cause: error });
    if (isProtocolFailure(error)) throw new OidcRejectedError({ cause: error });
    throw error;
  }
}

/**
 * Asks UserInfo about `subject`, or returns null when the provider lists no such endpoint.
 * @throws {OidcUnavailableError} When the request fails or gets anything but a 200.
 * @throws {OidcRejectedError} When the answer is about someone else or can't be read.
 */
async function fetchUserInfo(
  config: client.Configuration,
  accessToken: string,
  subject: string,
): Promise<ProfileClaims | null> {
  if (config.serverMetadata().userinfo_endpoint === undefined) return null;
  try {
    return await client.fetchUserInfo(config, accessToken, subject);
  } catch (error) {
    if (isTransportFailure(error) || isErrorStatus(error))
      throw new OidcUnavailableError({ cause: error });
    if (isProtocolFailure(error)) throw new OidcRejectedError({ cause: error });
    throw error;
  }
}

/** A provider URL that this server will not contact or send a browser to. */
class InsecureUrlError extends Error {
  constructor(detail: string) {
    super(`Refused a provider URL: ${detail}.`);
    this.name = 'InsecureUrlError';
  }
}

/**
 * Allows HTTPS anywhere and plain HTTP only on a loopback issuer's own origin.
 * @throws {InsecureUrlError} For any other URL.
 */
function assertAllowed(url: URL, issuer: URL): void {
  if (url.protocol === 'https:') return;
  if (url.protocol === 'http:' && issuer.protocol === 'http:' && url.origin === issuer.origin)
    return;
  throw new InsecureUrlError(`${url.protocol} ${url.host}`);
}

/** The loopback names the command line accepts for a development issuer. */
function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

/**
 * A failed or timed-out request, or a refused outbound URL. openid-client passes fetch's
 * TypeError through, reports timeouts as coded ClientErrors and wraps anything else, such as
 * our refusal from `customFetch`, in a ClientError whose cause is the original.
 */
function isTransportFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (!(error instanceof client.ClientError)) return false;
  return (
    error.code === 'OAUTH_TIMEOUT' ||
    error.code === 'OAUTH_ABORT' ||
    error.cause instanceof InsecureUrlError
  );
}

/** UserInfo answered with a status other than 200, with or without an authentication challenge. */
function isErrorStatus(error: unknown): boolean {
  return (
    error instanceof client.WWWAuthenticateChallengeError ||
    (error instanceof client.ClientError && error.code === 'OAUTH_RESPONSE_IS_NOT_CONFORM')
  );
}

/** An error openid-client raises for a response that fails its checks. */
function isProtocolFailure(error: unknown): boolean {
  return (
    error instanceof client.ClientError ||
    error instanceof client.ResponseBodyError ||
    error instanceof client.AuthorizationResponseError ||
    error instanceof client.WWWAuthenticateChallengeError
  );
}
