/**
 * OpenAI's chat completions API, and the OpenAI-compatible hosts the app also talks to
 * (OpenRouter), as tests fake them. These are services the app doesn't own, so tests answer their
 * requests with MSW handlers built here (add them with `network.use(...)`) and read what was sent
 * with `logOpenAi`. Works with the Node network (`./node.ts`) and the browser one alike.
 */
import { type HttpResponseResolver, http } from 'msw';
import { logRequests, type RequestEvents, type RequestLog } from './request-log';

/** The base URL (origin and version prefix) the app sends OpenAI requests to. */
export const OPENAI_BASE = 'https://api.openai.com/v1';

/** The base URL the app sends OpenRouter requests to; it speaks the same chat completions wire. */
export const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

/**
 * Answers every request to one path under an OpenAI-compatible base, such as
 * `/chat/completions`. `base` is OpenAI's unless the test is about another host.
 */
export function openAiRoute(
  path: string,
  resolver: HttpResponseResolver,
  base: string = OPENAI_BASE,
) {
  return http.all(`${base}${path}`, resolver);
}

/**
 * Logs every request the test sends to the hosts of `bases` (OpenAI's by default), answered or
 * not.
 */
export function logOpenAi(
  network: RequestEvents,
  bases: readonly string[] = [OPENAI_BASE],
): RequestLog {
  const origins = new Set(bases.map((base) => new URL(base).origin));
  return logRequests(network, (url) => origins.has(url.origin));
}
