/** The public address a server answers on behind a domain, parsed once at start. */

/** The origin, Host and scheme every generated URL and Host check uses in public mode. */
export interface PublicSite {
  /** `https://charts.example.org` or `http://host:8080`, without a trailing slash. */
  origin: string;
  /** The Host header to accept: lowercase, with the port only when it isn't the scheme's default. */
  host: string;
  /** True for https, which makes the sign-in cookie Secure. */
  secure: boolean;
}

/** A public site plus whether to believe a reverse proxy's forwarded headers. */
export interface Site extends PublicSite {
  trustProxy: boolean;
  /** Present only on the public demo, whose static editor lives outside the server. */
  editorPath?: '/app/';
  originSecret?: string;
}

/** A public URL that isn't a bare http or https origin. */
export class PublicUrlError extends Error {
  override name = 'PublicUrlError';
}

/**
 * Parses a public URL setting into the site the server answers on.
 *
 * @throws {PublicUrlError} When the text isn't an http or https origin, or carries credentials,
 *   a path, a query or a fragment.
 */
export function parsePublicUrl(text: string): PublicSite {
  let url: URL;
  try {
    url = new URL(text);
  } catch (error) {
    throw new PublicUrlError(`${text} is not a URL.`, { cause: error });
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new PublicUrlError(`${text} is not an http or https URL.`);
  if (url.username || url.password) throw new PublicUrlError(`${text} carries credentials.`);
  // `new URL` drops an empty `?` or `#`, so check the text for them too.
  if (url.pathname !== '/' || url.search || url.hash || /[?#]/.test(text))
    throw new PublicUrlError(`${text} has a path, query or fragment.`);
  return { origin: url.origin, host: url.host, secure: url.protocol === 'https:' };
}
