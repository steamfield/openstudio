/** Completes the record of the query behind a chart's rows from what an agent or a file knows. */
import type { QueryParam } from '../assistant/find-data';
import { ProjectFormatError } from '../errors';
import { checkDataOrigin } from '../project-format/data-origin';
import type { DataOrigin } from '../project-format/types';
import { outlineQuery } from './query-outline';

/** The public page for an OpenData provider/dataset reference. */
export function datasetPageUrl(ref: string): string {
  return `https://tryopendata.ai/datasets/${ref}`;
}

/** The query an agent or a saved result names. Only its text is needed. */
export interface QueryOriginInput {
  sql: string;
  /** What the data is. Defaults to the first dataset's name. */
  title?: string;
  params?: QueryParam[];
  /** When the rows were fetched, in ISO 8601. Defaults to now. */
  retrievedAt?: string;
}

/** The completed origin, or why there is none, as a sentence for the reply. */
export type QueryOriginResult = { ok: true; origin: DataOrigin } | { ok: false; reason: string };

/**
 * Works out the datasets, title and address of a query. Never throws: a chart is saved without its
 * query rather than refused over it.
 * @param now - Milliseconds since the epoch, for a query with no time of its own.
 */
export function queryOrigin(input: QueryOriginInput, now: number): QueryOriginResult {
  const { sql, params = [], retrievedAt = new Date(now).toJSON() } = input;
  const datasets = [...new Set(outlineQuery(sql).sources.map((ref) => ref.split(':')[0]))];
  const first = datasets[0];
  if (!first)
    return {
      ok: false,
      reason:
        'The query was not saved with the chart because it names no OpenData dataset in FROM or JOIN.',
    };
  const origin: DataOrigin = {
    kind: 'opendata',
    title: input.title ?? first,
    datasets,
    sql,
    params,
    retrievedAt,
    url: datasetPageUrl(first),
  };
  try {
    checkDataOrigin(origin);
  } catch (cause) {
    if (!(cause instanceof ProjectFormatError)) throw cause;
    return { ok: false, reason: `The query was not saved with the chart. ${cause.message}` };
  }
  return { ok: true, origin };
}
