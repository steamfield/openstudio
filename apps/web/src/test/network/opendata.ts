/**
 * OpenData's API as tests fake it. OpenData is a service the app doesn't own, so tests answer its
 * requests with MSW handlers built here and read what was sent with `logOpenData`. Response
 * bodies and sample datasets are in `../opendata.ts`.
 */
import {
  logRequests,
  type RequestEvents,
  type RequestLog,
} from '@openstudio/assistant/test/network/request-log';
import { type HttpResponseResolver, http } from 'msw';
import { openDataApiUrl } from '../../opendata/client';

/** The origin the app sends OpenData requests to. */
export const OPENDATA_ORIGIN = new URL(openDataApiUrl()).origin;

/** Answers every request to one OpenData API path, such as `/v1/discover/batch`. */
export function openDataRoute(path: string, resolver: HttpResponseResolver) {
  return http.all(`${OPENDATA_ORIGIN}${path}`, resolver);
}

/** Logs every request the test sends to OpenData's API, answered or not. */
export function logOpenData(network: RequestEvents): RequestLog {
  return logRequests(network, (url) => url.origin === OPENDATA_ORIGIN);
}
