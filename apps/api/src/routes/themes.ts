/** Declares accounts-mode theme, workspace default and font asset resources. */

import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_FONT_BYTES } from '@openstudio/core/theme/files';
import { ThemeAssetMissingError, ThemeNotFoundError } from '@openstudio/library/theme-errors';
import { THEME_ASSET_ID_PATTERN, THEME_ID_PATTERN } from '@openstudio/library/theme-ids';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { bodyLimit } from 'hono/body-limit';
import { BadRequestError, errorResponse } from '../errors';
import { type AppEnv, createRouter } from '../router';
import {
  ThemeAssetIdParam,
  ThemeDefaultSchema,
  ThemeIdParam,
  ThemeMetaSchema,
  ThemePutSchema,
  ThemeRecordSchema,
} from '../schemas/themes';
import { emptyQuery, jsonContent } from './openapi';

// Path refusals use theme-specific 404s rather than the shared validation hook's 400.
const params = z.object({
  id: z
    .string()
    .transform((id) => {
      if (!ThemeIdParam.safeParse({ id }).success) throw new ThemeNotFoundError(id);
      return id;
    })
    .openapi({ type: 'string', pattern: THEME_ID_PATTERN.source }),
});
const assetParams = z.object({
  id: z
    .string()
    .transform((id) => {
      if (!ThemeAssetIdParam.safeParse({ id }).success) throw new ThemeAssetMissingError([id]);
      return id;
    })
    .openapi({ type: 'string', pattern: THEME_ASSET_ID_PATTERN.source }),
});
const headers = z.object({
  'if-match': z.string().optional(),
  'if-none-match': z.string().optional(),
});
const list = createRoute({
  method: 'get',
  path: '/themes',
  operationId: 'listThemes',
  request: { query: emptyQuery },
  responses: {
    200: {
      description: 'Stored themes',
      content: jsonContent(z.object({ themes: z.array(ThemeRecordSchema) })),
    },
    400: errorResponse('Invalid query'),
  },
});
const get = createRoute({
  method: 'get',
  path: '/themes/{id}',
  operationId: 'getTheme',
  request: { params },
  responses: {
    200: { description: 'Stored theme', content: jsonContent(ThemeRecordSchema) },
    404: errorResponse('No theme with this id'),
  },
});
const put = createRoute({
  method: 'put',
  path: '/themes/{id}',
  operationId: 'putTheme',
  request: { params, headers, body: { required: true, content: jsonContent(ThemePutSchema) } },
  responses: {
    200: { description: 'Stored metadata', content: jsonContent(ThemeMetaSchema) },
    400: errorResponse('Invalid body or preconditions'),
    404: errorResponse('Theme or font asset missing'),
    409: errorResponse('Theme cannot be changed'),
    412: errorResponse('Theme revision changed'),
    413: errorResponse('Theme text exceeds 2 MiB of UTF-8'),
    415: errorResponse('Expected JSON'),
    422: errorResponse('Invalid theme'),
    507: errorResponse('Store is full'),
  },
});
const remove = createRoute({
  method: 'delete',
  path: '/themes/{id}',
  operationId: 'deleteTheme',
  request: { params, headers },
  responses: {
    204: { description: 'Theme deleted' },
    400: errorResponse('Invalid precondition'),
    404: errorResponse('Theme missing'),
    409: errorResponse('Theme cannot be changed'),
    412: errorResponse('Theme revision changed'),
    507: errorResponse('Store is full'),
  },
});
const getDefault = createRoute({
  method: 'get',
  path: '/theme-default',
  operationId: 'getThemeDefault',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Workspace default', content: jsonContent(ThemeDefaultSchema) },
    400: errorResponse('Invalid query'),
  },
});
const putDefault = createRoute({
  method: 'put',
  path: '/theme-default',
  operationId: 'putThemeDefault',
  request: { body: { required: true, content: jsonContent(ThemeDefaultSchema) } },
  responses: {
    204: { description: 'Workspace default saved' },
    400: errorResponse('Invalid default'),
    409: errorResponse('Default cannot be changed'),
    415: errorResponse('Expected JSON'),
    507: errorResponse('Store is full'),
  },
});
const putAsset = createRoute({
  method: 'post',
  path: '/theme-assets',
  operationId: 'putThemeAsset',
  middleware: bodyLimit({
    maxSize: MAX_FONT_BYTES,
    onError: () => {
      throw new ImportRefusedError('This font is over 2 MB. Choose a file of 2 MB or less.');
    },
  }),
  request: {
    body: {
      required: true,
      content: { 'application/octet-stream': { schema: z.string().openapi({ format: 'binary' }) } },
    },
  },
  responses: {
    200: { description: 'Content hash', content: jsonContent(z.object({ id: z.string() })) },
    400: errorResponse('Empty asset'),
    413: errorResponse('Font exceeds 2 MB'),
    507: errorResponse('Store is full'),
  },
});
const getAsset = createRoute({
  method: 'get',
  path: '/theme-assets/{id}',
  operationId: 'getThemeAsset',
  request: { params: assetParams },
  responses: {
    200: {
      description: 'Font bytes',
      content: { 'application/octet-stream': { schema: z.string().openapi({ format: 'binary' }) } },
    },
    404: errorResponse('Font asset missing'),
  },
});

/** Reads the theme API's strict revision preconditions.
 * @throws BadRequestError when headers conflict or a revision is malformed.
 */
function precondition(match: string | undefined, none?: string): number | null | undefined {
  if (match !== undefined && none !== undefined)
    throw new BadRequestError([
      {
        path: 'header.if-none-match',
        message: 'Use either If-Match or If-None-Match, not both.',
      },
    ]);
  if (none !== undefined) {
    if (none !== '*')
      throw new BadRequestError([
        {
          path: 'header.if-none-match',
          message: 'Expected * to create a new theme.',
        },
      ]);
    return null;
  }
  if (match === undefined) return undefined;
  const revision = /^"[0-9]+"$/.test(match) ? Number(match.slice(1, -1)) : Number.NaN;
  if (!Number.isSafeInteger(revision))
    throw new BadRequestError([
      {
        path: 'header.if-match',
        message: 'Expected a quoted revision such as "3".',
      },
    ]);
  return revision;
}

/** Builds the authenticated theme resources over the supplied store.
 * @throws BadRequestError for invalid preconditions or empty assets.
 * @throws ThemeNotFoundError or ThemeAssetMissingError for missing resources or invalid ids.
 * @throws ImportRefusedError for oversized assets.
 * @throws ThemeNotAllowedError, StaleThemeError, ThemeFormatError, StoreFullError or StoreUnavailableError from the store.
 */
export function themeRoutes(store: ThemeStore): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(list, async (c) => c.json({ themes: await store.list() }, 200))
    .openapi(get, async (c) => {
      const id = c.req.valid('param').id;
      const record = await store.get(id);
      if (!record) throw new ThemeNotFoundError(id);
      return c.json(record, 200);
    })
    .openapi(put, async (c) => {
      const id = c.req.valid('param').id;
      const { body, updatedAt } = c.req.valid('json');
      const header = c.req.valid('header');
      const expectedRevision = precondition(header['if-match'], header['if-none-match']);
      return c.json(
        await store.put(
          {
            meta: {
              id,
              name: id,
              revision: 0,
              updatedAt,
              status: 'ok',
              assetIds: [],
              editable: true,
            },
            body,
          },
          { expectedRevision },
        ),
        200,
      );
    })
    .openapi(remove, async (c) => {
      const id = c.req.valid('param').id;
      const header = c.req.valid('header');
      if (header['if-none-match'] !== undefined)
        throw new BadRequestError([
          {
            path: 'header.if-none-match',
            message: 'If-None-Match is not supported when deleting a theme.',
          },
        ]);
      const expectedRevision = precondition(header['if-match']);
      await store.delete(id, { expectedRevision: expectedRevision ?? undefined });
      return c.body(null, 204);
    })
    .openapi(getDefault, async (c) => c.json({ id: await store.getDefaultId() }, 200))
    .openapi(putDefault, async (c) => {
      await store.setDefaultId(c.req.valid('json').id);
      return c.body(null, 204);
    })
    .openapi(putAsset, async (c) => {
      const bytes = await c.req.arrayBuffer();
      if (bytes.byteLength === 0) throw new BadRequestError();
      return c.json({ id: await store.putAsset(new Blob([bytes])) }, 200);
    })
    .openapi(getAsset, async (c) => {
      const id = c.req.valid('param').id;
      const file = await store.getAsset(id);
      if (!file) throw new ThemeAssetMissingError([id]);
      c.header('Content-Type', 'application/octet-stream');
      c.header('Cache-Control', 'private, max-age=31536000, immutable');
      return c.body(await file.arrayBuffer(), 200);
    });
}
