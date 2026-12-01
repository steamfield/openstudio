import { z } from '@hono/zod-openapi';
import type { ChartMeta } from '@openstudio/library/types';

export const ChartMetaSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    typeLabel: z.string(),
    createdAt: z.number(),
    updatedAt: z.number(),
    revision: z.number(),
    bytes: z.number(),
    formatVersion: z.number().nullable(),
    status: z.enum(['ok', 'damaged', 'newer']),
    statusReason: z.string().optional(),
    thumbnail: z.string().optional(),
    themeId: z.string().optional(),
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
