/**
 * Anthropic's API as tests fake it. Anthropic is a service the app doesn't own, so tests answer its
 * requests with MSW handlers built here (add them with `network.use(...)`) and read what was sent with
 * `logAnthropic`. Works with the Node network (`./node.ts`) and the browser one alike.
 */
import { type HttpResponseResolver, http } from 'msw';
import { logRequests, type RequestEvents, type RequestLog } from './request-log';

/** The origin the app and the official SDK send Anthropic requests to. */
export const ANTHROPIC_ORIGIN = 'https://api.anthropic.com';

/** Answers every request to one Anthropic API path, such as `/v1/messages`; `*` matches any rest. */
export function anthropicRoute(path: string, resolver: HttpResponseResolver) {
  return http.all(`${ANTHROPIC_ORIGIN}${path}`, resolver);
}

/** Logs every request the test sends to Anthropic's API, answered or not. */
export function logAnthropic(network: RequestEvents): RequestLog {
  return logRequests(network, (url) => url.origin === ANTHROPIC_ORIGIN);
}
