/**
 * Model providers as the browser tests fake them. OpenRouter, OpenAI, Anthropic, Gemini and a
 * custom OpenAI-compatible endpoint are services the app doesn't own, so tests answer their
 * requests through the test's MSW network with the helper built here. The per-provider
 * handlers and request logs for tests that need no custom answering live in
 * `@openstudio/test-network` (`openai.ts`, `anthropic.ts`, `gemini.ts`).
 */
import { HttpResponse, http } from 'msw';
import { network } from './browser';

/** One request as it left the app: the URL, the method, lower-cased headers and the parsed body. */
export interface SentRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** Whether a URL belongs to the hosts a test fakes. */
export type HostMatcher = (url: URL) => boolean;

/** Matches requests to any of the given hostnames. */
export function hostIn(...hostnames: string[]): HostMatcher {
  return (url) => hostnames.includes(url.hostname);
}

/** OpenRouter, Anthropic and Gemini: the providers the app has a key setup for besides OpenAI. */
export const KEYED_PROVIDER_HOSTS = hostIn(
  'openrouter.ai',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
);

/** Matches every request that leaves the page's own origin. */
export const ANY_OFF_ORIGIN_HOST: HostMatcher = () => true;

/** Reads a request the way a test asserts on it, leaving the body readable for the responder. */
export async function readSent(request: Request): Promise<SentRequest> {
  const text =
    request.method === 'GET' || request.method === 'HEAD' ? '' : await request.clone().text();
  let body: unknown;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return {
    url: request.url,
    method: request.method,
    headers: Object.fromEntries(request.headers),
    body,
  };
}

/**
 * Answers every request to the hosts `matches` selects with `respond`, through the test's MSW
 * network, until the test ends. Requests to the page's own origin reach the real server, and a
 * request to a host `matches` refuses has no handler, so it is refused and fails the test. A
 * responder that throws or rejects fails the request the way a dropped connection does.
 * @returns Every matching request a responder received, in order.
 */
export function answerHosts(
  matches: HostMatcher,
  respond: (request: Request, sent: SentRequest) => Response | Promise<Response>,
): { requests: SentRequest[] } {
  const requests: SentRequest[] = [];
  network.use(
    http.all('*', async ({ request }) => {
      const url = new URL(request.url);
      if (url.origin === location.origin || !matches(url)) return undefined;
      const sent = await readSent(request);
      requests.push(sent);
      try {
        return await respond(request, sent);
      } catch {
        return HttpResponse.error();
      }
    }),
  );
  return { requests };
}
