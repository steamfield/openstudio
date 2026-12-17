/**
 * The OpenData REST client: dataset search, dataset metadata and SQL queries.
 * Key exchange lives in connect.ts. Every expected REST failure becomes an `OpenDataError`
 * with a kind the UI and the assistant's tools can act on.
 */

import { isDatasetRef } from '@openstudio/core/assistant/find-data';
import { isQueryParam } from '@openstudio/core/project-format/data-origin';
import { isStringList } from '@openstudio/core/project-format/fields';

/** OpenData's website, for dataset pages, sign-up and dataset requests. */
export const OPENDATA_SITE = 'https://tryopendata.ai';

const DEFAULT_API_URL = 'https://api.tryopendata.ai';

/** The API base URL: `VITE_OPENDATA_API_URL` when the build sets it, else OpenData's production API. */
export function openDataApiUrl(): string {
  return import.meta.env.VITE_OPENDATA_API_URL || DEFAULT_API_URL;
}

/** Why an OpenData request failed. */
export type OpenDataErrorKind =
  | 'signupRequired'
  | 'rateLimit'
  | 'auth'
  | 'refused'
  | 'unavailable'
  | 'network';

/** An expected OpenData failure, with a message written to be shown or handed to the model. */
export class OpenDataError extends Error {
  override name = 'OpenDataError';
  readonly kind: OpenDataErrorKind;
  readonly status?: number;
  readonly retryAfterSeconds?: number;
  /** Where to send the author to sign up, when OpenData asks for an account. */
  readonly signupUrl?: string;

  constructor(
    kind: OpenDataErrorKind,
    message: string,
    details: {
      status?: number;
      retryAfterSeconds?: number;
      signupUrl?: string;
      cause?: unknown;
    } = {},
  ) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.kind = kind;
    if (details.status !== undefined) this.status = details.status;
    if (details.retryAfterSeconds !== undefined) this.retryAfterSeconds = details.retryAfterSeconds;
    if (details.signupUrl !== undefined) this.signupUrl = details.signupUrl;
  }
}

/** One column of a dataset as search describes it. */
export interface DatasetColumn {
  name: string;
  type: string;
  description?: string;
  sampleValues: unknown[];
}

/** A search result, reduced to what the cards and the assistant use. */
export interface DatasetSummary {
  /** `provider/slug`. */
  ref: string;
  provider: string;
  slug: string;
  name: string;
  description?: string;
  descriptionLayman?: string;
  rows?: number;
  limitations: string[];
  temporalGranularity?: string;
  geographicScope?: string;
  /** The publishing agency's name, when OpenData provides it. */
  agency?: string;
  /** The period the data covers, as OpenData words it. */
  period?: string;
  /** The first and last covered years, present exactly when `period` is. */
  periodYears?: [number, number];
  /** When OpenData last updated the dataset, as an ISO date or timestamp. */
  lastUpdated?: string;
  columns: DatasetColumn[];
  views: string[];
  /** The dataset's page on OpenData. */
  pageUrl: string;
}

/** A suggested join between two datasets. */
export interface JoinHint {
  datasets: string[];
  joinKey: string;
  joinSql?: string;
}

/** A search's results, deduplicated across its queries. */
export interface DiscoverResult {
  datasets: DatasetSummary[];
  joinHints: JoinHint[];
  /** Searches left for an anonymous caller in the current window, from `X-RateLimit-Remaining`. */
  remaining?: number;
}

/** A columnar query result. */
export interface QueryResult {
  columns: string[];
  types: string[];
  rows: unknown[][];
  rowCount: number;
  /** Missing when the service gives no assurance of completeness. */
  truncated?: boolean;
  warnings: string[];
}

/** The calls the app makes to OpenData. Every method rejects with `OpenDataError` or the abort error. */
export interface OpenDataClient {
  /**
   * Searches the catalog with one to five queries; anonymous when `key` is absent.
   * @throws {OpenDataError} On any expected failure, including the anonymous search cap.
   */
  discover(
    queries: readonly string[],
    options: { key?: string; limitPerQuery?: number; signal?: AbortSignal },
  ): Promise<DiscoverResult>;
  /**
   * Reads one dataset's full metadata, as OpenData returns it.
   * @throws {OpenDataError} On any expected failure.
   */
  datasetMeta(
    ref: string,
    options: { key: string; signal?: AbortSignal },
  ): Promise<Record<string, unknown>>;
  /**
   * Runs one DuckDB SELECT across datasets and returns at most `rowLimit` rows.
   * @throws {OpenDataError} On any expected failure; `refused` carries OpenData's reason for bad SQL.
   */
  query(
    sql: string,
    params: readonly unknown[],
    options: { key: string; rowLimit: number; signal?: AbortSignal },
  ): Promise<QueryResult>;
}

const FALLBACK_MESSAGES: Record<OpenDataErrorKind, string> = {
  signupRequired: 'OpenData asks for a free account to keep searching.',
  rateLimit: 'OpenData is limiting requests right now. Try again in a minute.',
  auth: 'OpenData didn’t accept the key. Connect OpenData again.',
  refused: 'OpenData refused the request.',
  unavailable: 'OpenData had a problem answering. Try again.',
  network: 'Couldn’t reach OpenData.',
};

/** The page for a dataset on OpenData's website. */
export function datasetPageUrl(ref: string): string {
  return `${OPENDATA_SITE}/datasets/${ref}`;
}

function isAbort(error: unknown, signal: AbortSignal | undefined): boolean {
  return Boolean(signal?.aborted) || (error instanceof DOMException && error.name === 'AbortError');
}

function headerNumber(response: Response, name: string): number | undefined {
  const value = response.headers.get(name);
  if (value === null || value.trim() === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function objectOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

function detailOf(body: unknown): string | undefined {
  const detail = objectOf(body).detail;
  if (typeof detail === 'string') return text(detail);
  // FastAPI validation errors arrive as a list of { msg } objects.
  if (Array.isArray(detail)) {
    const messages = detail.map((item) => text(objectOf(item).msg)).filter(Boolean);
    return messages.length ? messages.join(' ') : undefined;
  }
  const fields = objectOf(detail);
  const parts = [
    fields.message,
    ...(Array.isArray(fields.errors) ? fields.errors : []),
    fields.hint,
  ];
  const sentences = parts.flatMap((part) => {
    if (typeof part !== 'string' || !part.trim()) return [];
    const sentence = part.trim().replace(/[.:;]+$/, '');
    return [/[!?]$/.test(sentence) ? sentence : `${sentence}.`];
  });
  return sentences.length ? sentences.join(' ') : undefined;
}

async function readJson(response: Response): Promise<unknown> {
  const body = await response.text();
  if (!body) return undefined;
  try {
    return JSON.parse(body);
  } catch (cause) {
    if (response.ok)
      throw new OpenDataError('unavailable', FALLBACK_MESSAGES.unavailable, {
        status: response.status,
        cause,
      });
    return undefined;
  }
}

function signupUrl(value: unknown): string {
  if (typeof value === 'string' && URL.canParse(value)) {
    const url = new URL(value);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  }
  return `${OPENDATA_SITE}/sign-up`;
}

function failure(response: Response, body: unknown): OpenDataError {
  const status = response.status;
  const detail = detailOf(body);
  const message = (kind: OpenDataErrorKind) => detail ?? FALLBACK_MESSAGES[kind];
  if (status === 429) {
    const fields = objectOf(body);
    const retryAfterSeconds = headerNumber(response, 'Retry-After');
    if (fields.reason === 'signup_required') {
      return new OpenDataError('signupRequired', message('signupRequired'), {
        status,
        signupUrl: signupUrl(fields.signup_url),
        ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
      });
    }
    return new OpenDataError('rateLimit', message('rateLimit'), {
      status,
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    });
  }
  if (status === 401 || status === 403)
    return new OpenDataError('auth', message('auth'), { status });
  if (status >= 400 && status < 500)
    return new OpenDataError('refused', message('refused'), { status });
  return new OpenDataError('unavailable', FALLBACK_MESSAGES.unavailable, { status });
}

function columnsOf(value: unknown): DatasetColumn[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const column = objectOf(item);
    const name = text(column.name);
    if (!name) return [];
    const description = text(column.description);
    return [
      {
        name,
        type: text(column.type) ?? 'unknown',
        ...(description ? { description } : {}),
        sampleValues: Array.isArray(column.sample_values) ? column.sample_values : [],
      },
    ];
  });
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.flatMap((item) => (text(item) ? [item as string] : [])) : [];
}

function viewNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const name = typeof item === 'string' ? text(item) : text(objectOf(item).name);
    return name ? [name] : [];
  });
}

function utcYear(value: unknown): number | undefined {
  const time = Date.parse(text(value) ?? '');
  return Number.isNaN(time) ? undefined : new Date(time).getUTCFullYear();
}

/** The covered years from OpenData's coverage timestamps: "1990–2024", one year, or nothing. */
function periodOf(start: unknown, end: unknown): string | undefined {
  const years = periodYearsOf(start, end);
  if (!years) return undefined;
  const [first, last] = years;
  return first === last ? String(first) : `${first}–${last}`;
}

/** The first and last covered years, or nothing when either end is missing. */
function periodYearsOf(start: unknown, end: unknown): [number, number] | undefined {
  const first = utcYear(start);
  const last = utcYear(end);
  return first === undefined || last === undefined ? undefined : [first, last];
}

function summaryOf(value: unknown): DatasetSummary | null {
  const dataset = objectOf(value);
  const provider = text(dataset.provider);
  const slug = text(dataset.slug);
  if (!provider || !slug) return null;
  const ref = `${provider}/${slug}`;
  if (!isDatasetRef(ref)) return null;
  const optional = {
    description: text(dataset.description),
    descriptionLayman: text(dataset.description_layman),
    rows: typeof dataset.rows === 'number' ? dataset.rows : undefined,
    temporalGranularity: text(dataset.temporal_granularity),
    geographicScope: text(dataset.geographic_scope),
    agency: text(dataset.provider_name),
    period: periodOf(dataset.temporal_coverage_start, dataset.temporal_coverage_end),
    periodYears: periodYearsOf(dataset.temporal_coverage_start, dataset.temporal_coverage_end),
    lastUpdated: text(dataset.last_synced_at),
  };
  return {
    ref,
    provider,
    slug,
    name: text(dataset.name) ?? ref,
    ...Object.fromEntries(Object.entries(optional).filter(([, field]) => field !== undefined)),
    limitations: stringList(dataset.known_limitations),
    columns: columnsOf(dataset.columns),
    views: viewNames(dataset.available_views ?? dataset.views),
    pageUrl: datasetPageUrl(ref),
  };
}

function joinHintsOf(value: unknown): JoinHint[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const hint = objectOf(item);
    const joinKey = text(hint.join_key);
    if (!joinKey) return [];
    const joinSql = text(hint.join_sql);
    return [{ datasets: stringList(hint.datasets), joinKey, ...(joinSql ? { joinSql } : {}) }];
  });
}

// Rows and headings are positional. Dropping even one malformed entry can change the
// meaning of the other cells, so refuse the response before preview or approval.
function queryResultOf(value: unknown): QueryResult {
  const body = objectOf(value);
  const { columns, types, rows, truncated, row_count: count } = body;
  const reported =
    typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : undefined;
  if (
    !isStringList(columns) ||
    (types !== undefined && !isStringList(types)) ||
    !Array.isArray(rows) ||
    (truncated !== undefined && typeof truncated !== 'boolean') ||
    (!truncated && reported !== undefined && reported !== rows.length) ||
    rows.some((row) => !Array.isArray(row) || !row.every(isQueryParam))
  )
    throw new OpenDataError(
      'refused',
      'OpenData returned inconsistent rows. Check the columns and run the query again.',
    );
  for (const [index, row] of rows.entries()) {
    if (row.length !== columns.length)
      throw new OpenDataError(
        'refused',
        `Row ${index + 2} has ${row.length} ${row.length === 1 ? 'value' : 'values'} and the header has ${columns.length} columns.`,
      );
  }
  return {
    columns,
    types: types ?? [],
    rows,
    rowCount: reported ?? rows.length,
    truncated,
    warnings: stringList(body.warnings),
  };
}

/**
 * Creates a client for OpenData's REST API at `baseUrl` (default `openDataApiUrl()`), calling
 * `fetch` (default the global) for every request.
 */
export function createOpenDataClient(
  options: { baseUrl?: string; fetch?: typeof fetch } = {},
): OpenDataClient {
  const baseUrl = (options.baseUrl ?? openDataApiUrl()).replace(/\/+$/, '');
  const send = options.fetch ?? ((input, init) => globalThis.fetch(input, init));

  async function request(
    path: string,
    init: { method: 'GET' | 'POST'; key?: string; body?: unknown; signal?: AbortSignal },
  ): Promise<{ response: Response; body: unknown }> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.key) headers.Authorization = `Bearer ${init.key}`;
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    try {
      const response = await send(`${baseUrl}${path}`, {
        method: init.method,
        headers,
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        ...(init.signal ? { signal: init.signal } : {}),
      });
      const body = await readJson(response);
      if (!response.ok) throw failure(response, body);
      return { response, body };
    } catch (cause) {
      if (cause instanceof OpenDataError || isAbort(cause, init.signal)) throw cause;
      throw new OpenDataError('network', FALLBACK_MESSAGES.network, { cause });
    }
  }

  return {
    async discover(queries, { key, limitPerQuery = 5, signal }) {
      const { response, body } = await request('/v1/discover/batch', {
        method: 'POST',
        body: { queries: [...queries], limit_per_query: limitPerQuery },
        ...(key ? { key } : {}),
        ...(signal ? { signal } : {}),
      });
      const fields = objectOf(body);
      const datasets = Array.isArray(fields.datasets)
        ? fields.datasets.flatMap((item) => summaryOf(item) ?? [])
        : [];
      const remaining = headerNumber(response, 'X-RateLimit-Remaining');
      return {
        datasets,
        joinHints: joinHintsOf(fields.join_hints),
        ...(remaining === undefined ? {} : { remaining }),
      };
    },
    async datasetMeta(ref, { key, signal }) {
      const { body } = await request(`/v1/datasets/${ref}/meta`, {
        method: 'GET',
        key,
        ...(signal ? { signal } : {}),
      });
      return objectOf(body);
    },
    async query(sql, params, { key, rowLimit, signal }) {
      const { body } = await request('/v1/query', {
        method: 'POST',
        key,
        body: { sql, params: [...params], row_limit: rowLimit, response_format: 'columnar' },
        ...(signal ? { signal } : {}),
      });
      return queryResultOf(body);
    },
  };
}
