/**
 * OpenData's API for browser tests: sample datasets, the responses OpenData sends, and
 * `stubOpenData`, which answers OpenData paths through the test's MSW network
 * (`network/opendata.ts` builds the handlers).
 */

import { HttpResponse } from 'msw';
import { network } from './network/browser';
import { openDataRoute } from './network/opendata';

/** A request that reached the faked OpenData API. */
export interface OpenDataRequest {
  method: string;
  /** The path after the API origin, such as `/v1/discover/batch`. */
  path: string;
  /** Header names are lower-cased. */
  headers: Record<string, string>;
  /** The parsed JSON body, or undefined when the request had none. */
  body: unknown;
}

/** Answers one request. Throwing (or rejecting) makes the `fetch` call reject. */
export type OpenDataResponder = (
  request: OpenDataRequest,
  signal: AbortSignal,
) => Response | Promise<Response>;

/** One dataset in the shape `/v1/discover/batch` returns it. */
export interface DatasetJson {
  provider: string;
  slug: string;
  name: string;
  provider_name?: string;
  rows?: number;
  description?: string;
  description_layman?: string;
  temporal_granularity?: string;
  geographic_scope?: string;
  columns?: { name: string; type: string; sample_values?: unknown[] }[];
  known_limitations?: string[];
  temporal_coverage_start?: string;
  temporal_coverage_end?: string;
  last_synced_at?: string;
}

/** HUD's Fair Market Rents: over the 20,000-row chart limit, with a known limitation. */
export const FAIR_MARKET_RENTS: DatasetJson = {
  provider: 'hud',
  slug: 'fair-market-rents',
  name: 'HUD Fair Market Rents',
  provider_name: 'U.S. Department of Housing and Urban Development',
  rows: 203_795,
  description_layman:
    'The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.',
  known_limitations: [
    'Estimates for small counties are based on the nearest metro area.',
    'Rents are set once a year.',
  ],
  temporal_coverage_start: '2005-01-01T00:00:00Z',
  temporal_coverage_end: '2025-01-01T00:00:00Z',
  last_synced_at: '2025-10-01T14:30:00Z',
};

/** BLS's Consumer Price Index: small enough to chart directly. */
export const CONSUMER_PRICE_INDEX: DatasetJson = {
  provider: 'bls',
  slug: 'cpi-u',
  name: 'BLS Consumer Price Index',
  provider_name: 'Bureau of Labor Statistics',
  rows: 3_000,
  description_layman: 'How much more or less things cost each month than they did in 1982 to 1984.',
};

/** The Census Bureau's median household income by state. */
export const MEDIAN_HOUSEHOLD_INCOME: DatasetJson = {
  provider: 'census',
  slug: 'median-household-income',
  name: 'Census Median Household Income',
  provider_name: 'U.S. Census Bureau',
  rows: 612,
  description_layman: 'The middle household income in each state, year by year.',
};

/** BLS's unemployment rate by state. */
export const STATE_UNEMPLOYMENT: DatasetJson = {
  provider: 'bls',
  slug: 'state-unemployment',
  name: 'BLS State Unemployment',
  provider_name: 'Bureau of Labor Statistics',
  rows: 9_800,
  description_layman: 'The share of each state’s workers who are looking for a job.',
};

/** A `/v1/discover/batch` answer with `datasets`, and `remaining` as the rate-limit header. */
export function discoverResponse(
  datasets: readonly DatasetJson[],
  options: { remaining?: number } = {},
): Response {
  return Response.json(
    { datasets, join_hints: [] },
    {
      headers:
        options.remaining === undefined
          ? {}
          : { 'X-RateLimit-Remaining': String(options.remaining) },
    },
  );
}

/** The 429 OpenData sends when an anonymous caller is out of free searches. */
export function signupRequiredResponse(signupUrl: string): Response {
  return Response.json(
    {
      detail: 'Free searches used. Create an account to continue.',
      reason: 'signup_required',
      signup_url: signupUrl,
    },
    { status: 429 },
  );
}

/** The query a discover request searched for. */
export function searchedQuery(request: OpenDataRequest): unknown {
  const { queries } = request.body as { queries: unknown[] };
  return queries[0];
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

/**
 * Answers requests to OpenData's API with `responders`, keyed by path, through the test's MSW
 * network. A request to any other OpenData path has no handler, so it is refused and fails the
 * test. The handlers are dropped when the test finishes.
 * @returns Every OpenData request a responder received, in order.
 */
export function stubOpenData(responders: Record<string, OpenDataResponder>) {
  const requests: OpenDataRequest[] = [];
  network.use(
    ...Object.entries(responders).map(([path, responder]) =>
      openDataRoute(path, async ({ request }) => {
        const rawBody = request.method === 'GET' ? '' : await request.clone().text();
        const captured: OpenDataRequest = {
          method: request.method,
          path,
          headers: Object.fromEntries(request.headers),
          body: rawBody ? JSON.parse(rawBody) : undefined,
        };
        requests.push(captured);
        try {
          return await responder(captured, request.signal);
        } catch {
          // A responder throws to fail the request the way a dropped connection does.
          return HttpResponse.error();
        }
      }),
    ),
  );
  return { requests };
}

/** Rejects when `signal` aborts, so a held response ends the way a real `fetch` would. */
export function untilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(abortError(signal)), { once: true });
  });
}
