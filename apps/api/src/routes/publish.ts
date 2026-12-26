/** Members publish a saved revision. Only administrators see the management controls. */
import { createRoute, z } from '@hono/zod-openapi';
import { isChartId } from '@openstudio/library/chart-id';
import type { AccountsDeps } from '../accounts/deps';
import type { Member } from '../accounts/types';
import { recordRequest } from '../audit';
import { AppError, errorResponse } from '../errors';
import type { Publishing } from '../publish/service';
import { createRouter } from '../router';
import {
  accountBodyRefusals,
  accountRefusals,
  accountWriteRefusals,
  adminRefusals,
  adminWriteRefusals,
  emptyQuery,
  jsonContent,
} from './openapi';
import { requireAdmin } from './require-admin';

const numeric = z.number().int().nonnegative();
const nullable = z.string().nullable();
const summary = z.object({
  chartId: z.string(),
  version: numeric,
  published: z.boolean(),
  publishedBy: nullable,
  publisher: nullable,
  publishedAt: numeric.nullable(),
  url: nullable,
  title: z.string(),
  fingerprint: nullable,
  noindex: z.boolean(),
});
const enabled = z.boolean();
const listings = z.object({ enabled, charts: z.array(summary) });
const detail = summary.extend({
  enabled,
  changed: z.boolean(),
  canUnpublish: z.boolean(),
  heightChanged: z.boolean(),
  snippets: z.object({ responsive: z.string(), iframe: z.string(), image: z.string() }).nullable(),
  versions: z.array(z.object({ version: numeric, url: z.string(), createdAt: numeric })),
});
const path = '/charts/{id}/publish';
const params = z.strictObject({ id: z.string().refine(isChartId) });
const status = { description: 'Publication and retained editions', content: jsonContent(detail) };
const missing = errorResponse('Chart not found');
const conflict = errorResponse('The public version changed');
const get = createRoute({
  path,
  method: 'get',
  operationId: 'publicationStatus',
  request: { params, query: emptyQuery },
  responses: {
    200: status,
    ...accountRefusals,
    404: missing,
    422: errorResponse('Invalid saved chart'),
  },
});
const publish = createRoute({
  path,
  method: 'post',
  operationId: 'publishChart',
  request: {
    params,
    query: emptyQuery,
    headers: z.object({
      'if-match': z
        .string()
        .regex(/^"[0-9]+"$/)
        .refine((value) => Number.isSafeInteger(Number(value.slice(1, -1)))),
    }),
    body: {
      required: true,
      content: jsonContent(
        z.strictObject({
          expectedVersion: numeric.default(0),
          noindex: z.boolean().default(false),
        }),
      ),
    },
  },
  responses: {
    200: status,
    ...accountBodyRefusals,
    404: missing,
    409: conflict,
    412: errorResponse('Chart revision changed'),
    413: errorResponse('Publication too large'),
    422: errorResponse('Cannot render this chart'),
    429: errorResponse('Publishing limit reached'),
    507: errorResponse('Publishing storage full'),
  },
});
const takeDown = createRoute({
  path,
  method: 'delete',
  operationId: 'unpublishChart',
  request: {
    params,
    query: z.strictObject({
      expectedVersion: z
        .string()
        .regex(/^[1-9]\d*$/)
        .refine((v) => Number.isSafeInteger(Number(v))),
    }),
  },
  responses: {
    200: status,
    ...accountWriteRefusals,
    404: missing,
    409: conflict,
    507: errorResponse('Storage full'),
  },
});
const list = createRoute({
  path: '/published',
  method: 'get',
  operationId: 'listPublications',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Library publication status', content: jsonContent(listings) },
    ...accountRefusals,
  },
});
const admin = createRoute({
  path: '/admin/published',
  method: 'get',
  operationId: 'managePublications',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Published charts', content: jsonContent(listings) },
    ...adminRefusals,
  },
});
const toggle = createRoute({
  path: '/admin/published',
  method: 'put',
  operationId: 'configurePublishing',
  request: {
    query: emptyQuery,
    body: { required: true, content: jsonContent(z.strictObject({ enabled })) },
  },
  responses: {
    200: { description: 'Publishing availability', content: jsonContent(z.object({ enabled })) },
    ...adminWriteRefusals,
    415: errorResponse('Expected JSON'),
  },
});

function actor(member: Member | null) {
  if (!member) throw new AppError('signed_out');
  return member;
}

/** The session guard supplies the member and verifies write origins and CSRF. */
export function publishRoutes(service: Publishing, accounts: AccountsDeps) {
  const router = createRouter();
  router.use('/admin/published', requireAdmin());
  router.openapi(list, (c) => c.json(service.list(), 200));
  router.openapi(admin, (c) => c.json(service.list(), 200));
  router.openapi(toggle, (c) => {
    const { enabled, changed } = service.configure(c.req.valid('json').enabled);
    if (changed)
      recordRequest(accounts, c, { action: 'publishing_settings_changed', detail: { enabled } });
    return c.json({ enabled }, 200);
  });
  router.openapi(get, async (c) =>
    c.json(await service.status(c.req.valid('param').id, actor(c.get('member'))), 200),
  );
  router.openapi(publish, async (c) => {
    const { id } = c.req.valid('param');
    const published = await service.publish(
      id,
      actor(c.get('member')),
      Number(c.req.valid('header')['if-match'].slice(1, -1)),
      c.req.valid('json'),
    );
    recordRequest(accounts, c, { action: 'published', target: id });
    return c.json(published, 200);
  });
  router.openapi(takeDown, async (c) => {
    const { id } = c.req.valid('param');
    const unpublished = await service.unpublish(
      id,
      actor(c.get('member')),
      Number(c.req.valid('query').expectedVersion),
    );
    recordRequest(accounts, c, { action: 'unpublished', target: id });
    return c.json(unpublished, 200);
  });
  return router;
}
