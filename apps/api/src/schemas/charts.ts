/** Declares chart metadata and private assistant shapes for the HTTP contract. */

import { z } from '@hono/zod-openapi';
import type { ChartMeta } from '@openstudio/library/types';

/** A member's current name, or null after removal. */
export const ChartPersonSchema = z
  .object({ id: z.string(), name: z.string().nullable() })
  .openapi('ChartPerson');

/** Metadata returned by chart resources and conflict refusals. */
export const ChartMetaSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    typeLabel: z.string(),
    createdBy: ChartPersonSchema.optional(),
    updatedBy: ChartPersonSchema.optional(),
    createdAt: z.number(),
    updatedAt: z.number(),
    revision: z.number(),
    bytes: z.number(),
    formatVersion: z.number().nullable(),
    status: z.enum(['ok', 'damaged', 'newer']),
    statusReason: z.string().optional(),
    thumbnail: z.string().optional(),
    themeId: z.string().optional(),
    projectId: z.string().optional(),
    search: z
      .object({
        description: z.string(),
        notes: z.string(),
        source: z.string(),
        byline: z.string(),
        columns: z.array(z.string()),
      })
      .optional(),
    pendingData: z.boolean().optional(),
    deletedAt: z.number().optional(),
  })
  .openapi('ChartMeta');

type Assert<T extends true> = T;
/** Both directions must compile when either the schema or the library contract changes. */
export type ChartMetaSchemaMatches = Assert<
  z.infer<typeof ChartMetaSchema> extends ChartMeta
    ? ChartMeta extends z.infer<typeof ChartMetaSchema>
      ? true
      : false
    : false
>;

const SharingScope = z.object({
  version: z.literal(1),
  owner: z.string(),
  chart: z.string(),
  destination: z.string(),
  source: z.string(),
  via: z.enum(['chart', 'public']),
});

/** Private assistant state, or null when a chart has none. */
export const AssistantRecordSchema = z
  .object({
    sendRows: z.boolean(),
    rowChoice: z.enum(['on', 'off']).optional(),
    rowScope: SharingScope.optional(),
    imageScope: SharingScope.optional(),
    sendImages: z.boolean().optional(),
    acceptedPublicSource: z
      .object({ datasets: z.array(z.string()), retrievedAt: z.string(), fingerprint: z.string() })
      .optional(),
    requestMode: z
      .object({
        replyId: z.string().min(1),
        kind: z.enum(['continuation', 'sizeReview', 'edit']),
      })
      .optional(),
    continuation: z
      .object({
        brief: z.array(z.string()),
        source: z.string(),
        rows: z.number().int().nonnegative(),
        columns: z.number().int().nonnegative(),
      })
      .optional(),
    transcript: z.object({
      entries: z.array(
        z.discriminatedUnion('role', [
          z.object({
            role: z.literal('you'),
            id: z.string(),
            text: z.string(),
            context: z.string().optional(),
          }),
          z.object({ role: z.literal('divider'), id: z.string(), text: z.string() }),
          z.object({
            role: z.literal('assistant'),
            id: z.string(),
            text: z.string(),
            status: z.enum([
              'running',
              'done',
              'stopped',
              'refused',
              'failed',
              'limit',
              'providerError',
              'hostEnded',
            ]),
            changes: z.array(
              z.object({
                label: z.string(),
                operation: z.string().regex(/^[^.\s]+\.[^.\s]+$/),
                ref: z.string().optional(),
                notice: z.string().optional(),
              }),
            ),
            error: z.string().optional(),
            detail: z.string().optional(),
            retryable: z.boolean().optional(),
            needs: z.literal('rows').optional(),
            comparison: z.literal('local').optional(),
            reversal: z.enum(['undone', 'redone', 'partial']).optional(),
          }),
        ]),
      ),
    }),
  })
  .nullable()
  .openapi('AssistantRecord');

/** The chart's last agent batch the running server remembers, in fixed descriptions, or null. */
export const LastAgentEditSchema = z
  .object({
    edit: z
      .object({
        revision: z.number().int().positive(),
        client: z.string().min(1),
        changes: z.array(z.string().min(1)).min(1),
      })
      .nullable(),
  })
  .openapi('LastAgentEdit');
