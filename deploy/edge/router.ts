/**
 * The Worker in front of studio.steamfield.io. Static files are served by Workers assets and
 * never reach it; it runs only for the server paths wrangler.jsonc lists, and forwards them
 * to the OpenStudio server when this deploy is set up for one. A deploy with no origin set
 * keeps serving the static site and refuses the server paths.
 */
import { originRequest, visitorAddress, visitorResponse } from './forward';
import { originSettings } from './origin-config';
import { isServerPath } from './server-paths';

/** Bindings supplied to the static demo router at deployment. */
export interface RouterEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  OPENSTUDIO_ORIGIN?: string;
  OPENSTUDIO_ORIGIN_SECRET?: string;
}

/** A refusal that says nothing about the request and is never cached. */
function refusal(status: number): Response {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Forwards one server request to the origin. A missing or unsafe setting and an origin that
 * can't be reached are both 503, so the editor shows its stopped-server state.
 */
async function forwardToOrigin(request: Request, env: RouterEnv): Promise<Response> {
  const settings = originSettings(env);
  if (!settings) return refusal(503);
  const address = visitorAddress(request);
  // Cloudflare always sets CF-Connecting-IP. Without it the origin would count every visitor
  // as one, so the request is refused rather than sent without an address.
  if (!address) return refusal(400);
  try {
    const upstream = await fetch(originRequest(request, settings, address));
    return visitorResponse(upstream, new URL(request.url).pathname);
  } catch (error) {
    // Exception messages and stacks can contain private capability URLs.
    console.error(
      'OpenStudio origin request failed',
      error instanceof Error ? error.name : typeof error,
    );
    return refusal(503);
  }
}

/** Serves server paths from the origin and everything else from the static assets. */
export default {
  async fetch(request: Request, env: RouterEnv): Promise<Response> {
    if (!isServerPath(new URL(request.url).pathname)) return env.ASSETS.fetch(request);
    return forwardToOrigin(request, env);
  },
};
