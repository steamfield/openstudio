/** The `origin` input of `create_chart` and `replace_data`: the query behind the rows they save. */

import { z } from '@hono/zod-openapi';
import { type QueryOriginResult, queryOrigin } from '@openstudio/core/opendata/query-origin';
import type { StudioProject } from '@openstudio/core/project';

/** Only wrong types are refused here. A query that can't be used costs a note, not the save. */
export const queryInput = z.strictObject({
  sql: z.string().describe('The SQL exactly as it was run, with its dataset names.'),
  title: z.string().optional().describe('What the rows are. Defaults to the first dataset.'),
  params: z
    .array(z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .optional()
    .describe('The values bound to each ? in the SQL, in order.'),
  retrievedAt: z.string().optional().describe('When the query ran, in ISO 8601. Defaults to now.'),
});

/**
 * Completes the query named in a tool's arguments, or undefined when none was.
 * @param now - Milliseconds since the epoch, for a query with no time of its own.
 * @throws {z.ZodError} When a caller other than the SDK passes an unchecked `origin`.
 */
export function readQuery(
  input: Record<string, unknown>,
  now: number,
): QueryOriginResult | undefined {
  return input.origin === undefined ? undefined : queryOrigin(queryInput.parse(input.origin), now);
}

/** The project with its query recorded, or as it was when there is no usable query. */
export function withQuery(project: StudioProject, query?: QueryOriginResult): StudioProject {
  return query?.ok ? { ...project, dataOrigin: query.origin } : project;
}

/** Why the query wasn't kept, for the reply. Empty when it was, or when none was sent. */
export function queryNotes(query?: QueryOriginResult): string[] {
  return query && !query.ok ? [query.reason] : [];
}
