/** Completes the record of the query behind a chart's rows from what an agent or a file knows. */
import type { QueryParam } from '../assistant/find-data';
import type { DataOrigin } from '../project-format/types';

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
export function queryOrigin(_input: QueryOriginInput, _now: number): QueryOriginResult {
  return { ok: false, reason: 'The query was not saved with the chart. This is not built yet.' };
}
