/**
 * Declares library project shapes for the HTTP contract. Request bodies carry only the fields an
 * author may choose; identity, ids and visibility always come from the server.
 */

import { z } from '@hono/zod-openapi';
import type { LibraryProject } from '@openstudio/library/projects';
import { ChartPersonSchema } from './charts';

/** A workspace project as the store returns it. */
export const LibraryProjectSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    note: z.string(),
    archived: z.boolean(),
    createdAt: z.number(),
    createdBy: ChartPersonSchema.optional(),
    visibility: z.literal('workspace'),
  })
  .openapi('LibraryProject');

type Assert<T extends true> = T;
/** Both directions must compile when either the schema or the library contract changes. */
export type LibraryProjectSchemaMatches = Assert<
  z.infer<typeof LibraryProjectSchema> extends LibraryProject
    ? LibraryProject extends z.infer<typeof LibraryProjectSchema>
      ? true
      : false
    : false
>;

/** A new project's name and optional note. The store trims and checks both. */
export const CreateProjectSchema = z
  .strictObject({ name: z.string(), note: z.string().optional() })
  .openapi('CreateProject');

/** The project fields an author may change. The store refuses an empty change. */
export const ProjectPatchSchema = z
  .strictObject({
    name: z.string().optional(),
    note: z.string().optional(),
    archived: z.boolean().optional(),
  })
  .openapi('ProjectPatch');

/** A chart's destination project, or null to leave it unfiled. */
export const ChartProjectSchema = z
  .strictObject({
    projectId: z.string().nullable(),
    undoFrom: z
      .string()
      .nullable()
      .optional()
      .describe(
        'Undo only if this is still the current project. An archived destination must be the previous filing in this server session.',
      ),
  })
  .openapi('ChartProject');

/** The opaque single-use receipt that undoes one project removal. */
export const ProjectReceiptSchema = z
  .strictObject({ receipt: z.string().min(1) })
  .openapi('ProjectReceipt');
