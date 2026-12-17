/** Sentences the OpenData search and data plan show the author. */

import { OPENDATA_SITE } from './client';

/** Names the service that receives the search. */
export const SEARCH_SENT_TO_OPENDATA_COPY = 'Your search is sent to OpenData.';

/** Under the search field, before anything is searched. */
export const SEARCH_SENT_COPY = `Searches tables from agencies like the Census Bureau, BLS and the Fed, via OpenData. ${SEARCH_SENT_TO_OPENDATA_COPY}`;

/** Searches that show the kind of question that works, checked against OpenData's catalog. */
export const EXAMPLE_SEARCHES: readonly string[] = [
  'Unemployment rate since 2000',
  'Median household income by state',
  'US electricity generation by source',
];

/** Beside a dataset's row count when it's more than a chart takes directly. */
export const TOO_LARGE_COPY = 'too large to chart directly';

/** When an anonymous author has one search left in the window. */
export const LAST_FREE_SEARCH_COPY =
  '1 free search left this hour. A free OpenData account removes the limit.';

/** Title and body of the prompt shown when anonymous searches run out. */
export const SIGNUP_REQUIRED_TITLE = 'You’ve used this hour’s free searches';
export const SIGNUP_REQUIRED_BODY =
  'Create a free OpenData account to keep searching and to use this data in a chart.';

/** Where to sign up when OpenData's refusal names no page. */
export const SIGN_UP_URL = `${OPENDATA_SITE}/sign-up`;

/** When no dataset matches. */
export const NO_MATCH_COPY = 'OpenData has nothing on this yet.';

/** Where to ask OpenData for a dataset it doesn't have. */
export const REQUEST_DATASET_URL = `${OPENDATA_SITE}/request`;

/** When OpenData can't be reached or failed. */
export const UNREACHABLE_TITLE = 'Couldn’t reach OpenData';
export const UNREACHABLE_BODY = 'Check your connection and search again.';

/** When OpenData refuses a search; service detail stays in a disclosure. */
export const SEARCH_REFUSED_TITLE = 'OpenData couldn’t run this search';
export const SEARCH_REFUSED_BODY = 'Try shorter or different words.';
export const SEARCH_RATE_LIMIT_BODY = 'Wait a minute, then search again.';

/** When OpenData rejects the stored key, which is then forgotten. */
export const OPENDATA_DISCONNECTED_TITLE = 'OpenData didn’t accept your connection';
export const OPENDATA_DISCONNECTED_BODY = 'Reconnect OpenData to keep searching.';
/** The assistant's shared sentence for the same rejection. */
export const OPENDATA_EXPIRED_COPY = `${OPENDATA_DISCONNECTED_TITLE}. ${OPENDATA_DISCONNECTED_BODY}`;

/** A connection failure, with technical detail kept behind Details. */
export const CONNECT_FAILED_TITLE = 'OpenData didn’t finish connecting';
export const CONNECT_FAILED_BODY = 'Try connecting again.';

/** App-written steps while find-data tools work; query steps use the model's description. */
export function searchingOpenDataCopy(queries: readonly string[]): string {
  return `Searching OpenData for “${queries.join(', ')}”`;
}
export const READING_DATASET_COPY = 'Reading the dataset details';

/** A refused consent is an outcome, not a connection failure. */
export const CONNECT_DENIED_COPY = 'OpenData wasn’t connected.';

/** Shared by the assistant’s plan and the saved source on Data. */
export const VIEW_OPENDATA_COPY = 'View on OpenData';
export const SHOW_QUERY_COPY = 'Show query';
