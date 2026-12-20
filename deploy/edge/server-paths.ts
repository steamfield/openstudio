/**
 * The paths on studio.steamfield.io that belong to the OpenStudio server rather than the
 * static site. wrangler.jsonc lists the same patterns in `assets.run_worker_first`, so only
 * these requests run the Worker; the router checks them again so a request that reaches it
 * any other way is still served as a static asset and never forwarded.
 */

/**
 * The server's paths, in the `run_worker_first` glob form: a trailing `/*` matches anything
 * below that folder, and every other entry matches only itself.
 */
export const SERVER_PATHS = [
  '/_studio/*',
  '/mcp',
  '/setup',
  '/sign-in',
  '/sign-in/*',
  '/sign-out',
  '/_pages/*',
  '/invite/*',
  '/reset/*',
  '/request-access',
  '/request/*',
  '/p/*',
] as const;

/**
 * Server paths whose responses carry nothing private: the server pages' fonts and published
 * charts, which keep the server's own cache headers. Every other server response is marked
 * `no-store`, since it answers a signed-in member or carries a capability in its URL.
 */
const PUBLIC_PATHS = ['/_pages/*', '/p/*'] as const;

function matches(pattern: string, pathname: string): boolean {
  if (pattern.endsWith('/*')) return pathname.startsWith(pattern.slice(0, -1));
  return pathname === pattern;
}

/** Whether a request path is one of the server's, compared exactly as received. */
export function isServerPath(pathname: string): boolean {
  return SERVER_PATHS.some((pattern) => matches(pattern, pathname));
}

/** Whether a server path's response may keep the cache headers the server gave it. */
export function isPublicServerPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((pattern) => matches(pattern, pathname));
}
