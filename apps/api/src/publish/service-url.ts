const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Parses a service address and refuses one that would send credentials in the clear.
 * HTTPS is required, except plain HTTP to a loopback host, which only tests use.
 *
 * @throws {Error} When the address is malformed, not HTTPS, or carries credentials, a query or a fragment.
 */
export function serviceUrl(text: string, what: string): URL {
  const url = URL.parse(text);
  if (!url) throw new Error(`${what} is not a valid URL`);
  const secure =
    url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
  if (!secure) throw new Error(`${what} must use HTTPS`);
  if (url.username || url.password || url.search || url.hash)
    throw new Error(`${what} must not include credentials, a query or a fragment`);
  return url;
}
