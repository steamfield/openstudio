/**
 * A small but real OpenID Connect provider on a loopback port: discovery, an authorization
 * endpoint that redirects back with a code, a token endpoint that checks the client secret, the
 * redirect URI and the PKCE verifier, RS256 ID tokens verifiable through its JWKS, and a UserInfo
 * endpoint that answers the access token's owner.
 */
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

/** Who the person is at the provider for one authorization. */
export interface ProviderIdentity {
  sub: string;
  email?: string;
  email_verified?: unknown;
  /** Claims that replace the token's own, such as a wrong `nonce`, `aud` or `iss`. */
  claims?: Record<string, unknown>;
  /** What UserInfo says besides the subject, or in its place. */
  userinfo?: Record<string, unknown>;
  /** Corrupts the ID token's signature. */
  tamper?: boolean;
}

/** Options that make the provider misbehave in one specific way. */
export interface ProviderOptions {
  clientId: string;
  clientSecret: string;
  /** Overrides discovery fields, given the issuer URL. */
  metadata?: (issuer: string) => Record<string, unknown>;
  /** Status for the discovery document; 200 unless set. */
  discoveryStatus?: number;
  delayDiscovery?: Promise<void>;
  /** Runs while the token request is in progress, before the response is sent. */
  duringToken?: () => void;
  /** Runs while the UserInfo request is in progress, before the response is sent. */
  duringUserinfo?: () => void;
  /** Status for UserInfo; 200 unless set. */
  userinfoStatus?: number;
}

interface PendingCode {
  identity: ProviderIdentity;
  nonce: string;
  challenge: string;
  redirectUri: string;
}

/** A running provider; `stop` must be called when the test ends. */
export interface TestProvider {
  issuer: string;
  /** The path of every request so far, in order. */
  requests: string[];
  /** Authorizes `identity` at the URL the app redirected to and returns the callback URL. */
  authorize(authorizationUrl: string, identity: ProviderIdentity): Promise<string>;
  stop(): void;
}

const KEY_ID = 'test-key';

/** Starts the provider on a free loopback port. */
export function startProvider(options: ProviderOptions): TestProvider {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: KEY_ID, alg: 'RS256', use: 'sig' };
  const codes = new Map<string, PendingCode>();
  const grants = new Map<string, ProviderIdentity>();
  const requests: string[] = [];
  let next: ProviderIdentity | null = null;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request): Promise<Response> {
      const url = new URL(request.url);
      requests.push(url.pathname);
      if (url.pathname === '/.well-known/openid-configuration') {
        await options.delayDiscovery;
        return Response.json(discovery(issuer, options), {
          status: options.discoveryStatus ?? 200,
        });
      }
      if (url.pathname === '/jwks') return Response.json({ keys: [jwk] });
      if (url.pathname === '/authorize') return authorizeEndpoint(url, options, codes, next);
      if (url.pathname === '/token') {
        const form = new URLSearchParams(await request.text());
        const pending = redeem(form, options, codes);
        if (!pending) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        options.duringToken?.();
        const idToken = signedIdToken(privateKey, issuer, options.clientId, pending);
        const accessToken = randomBytes(16).toString('hex');
        grants.set(accessToken, pending.identity);
        return Response.json({
          access_token: accessToken,
          token_type: 'Bearer',
          id_token: idToken,
        });
      }
      if (url.pathname === '/userinfo') return userinfoEndpoint(request, options, grants);
      return new Response(null, { status: 404 });
    },
  });
  const issuer: string = `http://127.0.0.1:${server.port}`;
  return {
    issuer,
    requests,
    async authorize(authorizationUrl, identity) {
      next = identity;
      const response = await fetch(authorizationUrl, { redirect: 'manual' });
      next = null;
      const location = response.headers.get('location');
      if (response.status !== 302 || !location)
        throw new Error(`The provider refused the authorization request (${response.status}).`);
      return location;
    },
    stop: () => server.stop(true),
  };
}

/** The discovery document, with any test overrides applied. */
function discovery(issuer: string, options: ProviderOptions) {
  return {
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    userinfo_endpoint: `${issuer}/userinfo`,
    jwks_uri: `${issuer}/jwks`,
    response_types_supported: ['code'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['client_secret_post'],
    ...options.metadata?.(issuer),
  };
}

/** Checks the authorization request the way a provider would and redirects with a code. */
function authorizeEndpoint(
  url: URL,
  options: ProviderOptions,
  codes: Map<string, PendingCode>,
  identity: ProviderIdentity | null,
): Response {
  const query = url.searchParams;
  const redirectUri = query.get('redirect_uri');
  const valid =
    identity &&
    redirectUri &&
    query.get('client_id') === options.clientId &&
    query.get('response_type') === 'code' &&
    query.get('scope')?.split(' ').includes('openid') &&
    query.get('code_challenge_method') === 'S256';
  if (!valid) return new Response(null, { status: 400 });
  const code = randomBytes(16).toString('hex');
  codes.set(code, {
    identity,
    redirectUri,
    nonce: query.get('nonce') ?? '',
    challenge: query.get('code_challenge') ?? '',
  });
  const back = new URL(redirectUri);
  back.searchParams.set('code', code);
  back.searchParams.set('state', query.get('state') ?? '');
  return new Response(null, { status: 302, headers: { location: back.href } });
}

/** Uses up a code when the client, redirect URI and PKCE verifier all match. */
function redeem(
  form: URLSearchParams,
  options: ProviderOptions,
  codes: Map<string, PendingCode>,
): PendingCode | null {
  const code = form.get('code') ?? '';
  const pending = codes.get(code);
  codes.delete(code);
  const verifier = form.get('code_verifier') ?? '';
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const valid =
    pending &&
    form.get('grant_type') === 'authorization_code' &&
    form.get('client_id') === options.clientId &&
    form.get('client_secret') === options.clientSecret &&
    form.get('redirect_uri') === pending.redirectUri &&
    challenge === pending.challenge;
  return valid ? pending : null;
}

/** Answers with the claims of whoever the bearer token was issued to. */
function userinfoEndpoint(
  request: Request,
  options: ProviderOptions,
  grants: Map<string, ProviderIdentity>,
): Response {
  options.duringUserinfo?.();
  const token = request.headers.get('authorization')?.slice('Bearer '.length) ?? '';
  const owner = grants.get(token);
  if (!owner) return new Response(null, { status: 401 });
  const status = options.userinfoStatus ?? 200;
  return Response.json({ sub: owner.sub, ...owner.userinfo }, { status });
}

/** An RS256 ID token for the pending authorization. */
function signedIdToken(
  privateKey: Parameters<typeof sign>[2],
  issuer: string,
  audience: string,
  pending: PendingCode,
): string {
  const now = Math.floor(Date.now() / 1000);
  const { sub, email, email_verified, claims, tamper } = pending.identity;
  const payload = {
    iss: issuer,
    aud: audience,
    sub,
    iat: now,
    exp: now + 300,
    nonce: pending.nonce,
    ...(email === undefined ? {} : { email }),
    ...(email_verified === undefined ? {} : { email_verified }),
    ...claims,
  };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const input = `${encode({ alg: 'RS256', typ: 'JWT', kid: KEY_ID })}.${encode(payload)}`;
  const signature = sign('sha256', Buffer.from(input), privateKey);
  if (tamper) signature[0] = (signature[0] ?? 0) ^ 0xff;
  return `${input}.${signature.toString('base64url')}`;
}
