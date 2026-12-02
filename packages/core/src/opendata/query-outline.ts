/**
 * Outlines a DuckDB SELECT for display on a data plan: the datasets it reads, its filters,
 * grouping, ordering and row limit, as written in the query. Display only; it never validates SQL.
 */

/** The parts of a query an author checks before accepting its result, each as written in the SQL. */
export interface QueryOutline {
  /** Every `provider/dataset` (or `provider/dataset:view`) the query reads, in order, without quotes. */
  sources: string[];
  /** The outermost query's WHERE and HAVING conditions, split on top-level AND. */
  filters: string[];
  /** The outermost query's GROUP BY items. */
  grouping: string[];
  /** The outermost query's ORDER BY items. */
  ordering: string[];
  /** The outermost query's numeric LIMIT, when it has one. */
  limit?: number;
}

/**
 * Outlines `sql`, ignoring string literals and comments. Text that isn't a SELECT or WITH query
 * outlines to empty lists.
 */
export function outlineQuery(sql: string): QueryOutline {
  throw new Error(`not implemented: outlineQuery(${sql.length})`);
}
