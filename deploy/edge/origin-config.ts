/**
 * Reads the Worker's origin settings. Forwarding is optional: a deploy without them serves
 * the static site as before and refuses the server's paths, and a setting that is present
 * but unsafe is refused the same way rather than guessed at.
 */

/** Where the Worker forwards server requests, and the secret that proves they came from it. */
export interface OriginSettings {
  origin: URL;
  secret: string;
}

/** Hostnames that may use plain HTTP, for `wrangler dev` against a server on this machine. */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** A header value made only of visible ASCII, so it can't split or end a header line. */
const HEADER_TOKEN = /^[\x21-\x7e]+$/;

/**
 * Parses the configured origin: a bare `https://host[:port]`, or `http://` on loopback. A
 * value with a path, query, fragment or credentials is refused, since the router appends the
 * request's own path and anything else there would change where requests land.
 */
export function parseOrigin(value: string | undefined): URL | undefined {
  if (!value || !URL.canParse(value)) return undefined;
  const origin = new URL(value);
  const transportAllowed =
    origin.protocol === 'https:' ||
    (origin.protocol === 'http:' && LOOPBACK_HOSTS.has(origin.hostname));
  const bare =
    origin.username === '' &&
    origin.password === '' &&
    origin.pathname === '/' &&
    origin.search === '' &&
    origin.hash === '' &&
    !value.includes('?') &&
    !value.includes('#');
  return transportAllowed && bare ? origin : undefined;
}

/**
 * The origin and secret from the Worker's bindings, or `undefined` when either is missing or
 * unusable, in which case no server request may leave the Worker.
 */
export function originSettings(env: {
  OPENSTUDIO_ORIGIN?: string;
  OPENSTUDIO_ORIGIN_SECRET?: string;
}): OriginSettings | undefined {
  const origin = parseOrigin(env.OPENSTUDIO_ORIGIN);
  const secret = env.OPENSTUDIO_ORIGIN_SECRET;
  if (!origin || !secret || !HEADER_TOKEN.test(secret)) return undefined;
  return { origin, secret };
}
