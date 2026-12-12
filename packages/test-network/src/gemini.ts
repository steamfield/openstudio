/**
 * Gemini's API as tests fake it. Gemini is a service the app doesn't own, so tests answer its
 * requests with MSW handlers built here (add them with `network.use(...)`) and read what was sent with
 * `logGemini`. Works with the Node network (`./node.ts`) and the browser one alike.
 */
import { type HttpResponseResolver, http } from 'msw';
import { logRequests, type RequestEvents, type RequestLog } from './request-log';

/** The origin the app and the official SDK send Gemini requests to. */
export const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com';

/** Answers every request to one Gemini API path, such as `/v1beta/models`. A model
 * action (`/v1beta/models/gemini-x:streamGenerateContent`) has a colon MSW would read as a parameter, so
 * match it with `*` (`/v1beta/models/*`). */
export function geminiRoute(path: string, resolver: HttpResponseResolver) {
  return http.all(`${GEMINI_ORIGIN}${path}`, resolver);
}

/** Logs every request the test sends to Gemini's API, answered or not. */
export function logGemini(network: RequestEvents): RequestLog {
  return logRequests(network, (url) => url.origin === GEMINI_ORIGIN);
}
