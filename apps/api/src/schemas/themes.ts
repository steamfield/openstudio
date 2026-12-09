/** Declares theme metadata, serialized bodies, defaults and path parameters for the HTTP contract. */

import { z } from '@hono/zod-openapi';
import { ImportRefusedError } from '@openstudio/core/errors';
import { THEME_ASSET_ID_PATTERN, THEME_ID_PATTERN } from '@openstudio/library/theme-ids';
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

/** A theme write with the caller's update timestamp.
 * @throws ImportRefusedError when its decoded body exceeds 2 MiB of UTF-8.
 */
export const ThemePutSchema = z.strictObject({
  body: z
    .string()
    .transform((body) => {
      if (new TextEncoder().encode(body).byteLength > 2 * 1024 * 1024)
        throw new ImportRefusedError('This theme is over 2 MB. Choose a theme of 2 MB or less.');
      return body;
    })
    .openapi({
      type: 'string',
      maxLength: 2 * 1024 * 1024,
      description: 'At most 2 MiB of UTF-8 theme text.',
    }),
  updatedAt: z.number().finite(),
});

const themeId = z.string().regex(THEME_ID_PATTERN);

/** The workspace default theme id, independent of whether the theme exists. */
export const ThemeDefaultSchema = z.strictObject({ id: themeId.nullable() });

/** The id on a theme resource path. */
export const ThemeIdParam = z.object({ id: themeId });

/** The lowercase SHA-256 content hash on a theme asset path. */
export const ThemeAssetIdParam = z.object({ id: z.string().regex(THEME_ASSET_ID_PATTERN) });
