/** Declares theme metadata, serialized bodies, defaults and path parameters for the HTTP contract. */

import { z } from '@hono/zod-openapi';
import type { ThemeMeta } from '@openstudio/library/theme-types';

/** Metadata returned by theme resources and stale-write refusals. */
export const ThemeMetaSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    revision: z.number().finite(),
    updatedAt: z.number().finite(),
    status: z.enum(['ok', 'damaged', 'newer']),
    assetIds: z.array(z.string()),
    editable: z.boolean(),
  })
  .openapi('ThemeMeta');

type Assert<T extends true> = T;
/** Both directions must compile when either the schema or the library contract changes. */
export type ThemeMetaSchemaMatches = Assert<
  z.infer<typeof ThemeMetaSchema> extends ThemeMeta
    ? ThemeMeta extends z.infer<typeof ThemeMetaSchema>
      ? true
      : false
    : false
>;

/** A stored theme's metadata and exact serialized body. */
export const ThemeRecordSchema = z
  .object({ meta: ThemeMetaSchema, body: z.string() })
  .openapi('ThemeRecord');

/** A theme write with the caller's update timestamp. */
export const ThemePutSchema = z.strictObject({ body: z.string(), updatedAt: z.number().finite() });

const themeId = z.string().regex(/^[a-z0-9-]{1,100}$/);

/** The workspace default theme id, independent of whether the theme exists. */
export const ThemeDefaultSchema = z.strictObject({ id: themeId.nullable() });

/** The id on a theme resource path. */
export const ThemeIdParam = z.object({ id: themeId });

/** The lowercase SHA-256 content hash on a theme asset path. */
export const ThemeAssetIdParam = z.object({ id: z.string().regex(/^[a-f0-9]{64}$/) });
