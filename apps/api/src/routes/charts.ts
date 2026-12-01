/** Declares chart resources and their private assistant subresource through the shared router. */

import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { ProjectFormatError } from '@openstudio/core/errors';
import { parseProject } from '@openstudio/core/project';
import { type AssistantRecord, parseAssistantRecord } from '@openstudio/library/assistant-record';
import { isChartId } from '@openstudio/library/chart-id';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import type { ChartMeta, ChartStore, PutOptions } from '@openstudio/library/types';
import { BadRequestError, errorResponse } from '../errors';
import { type AppEnv, createRouter } from '../router';
import { ChartMetaSchema } from '../schemas/charts';

const json = <T>(schema: T) => ({ 'application/json': { schema } });
const params = z.object({ id: z.string() });
const timestamp = z.string().min(1).transform(Number).pipe(z.number().finite());
const failure = {
  404: errorResponse('No chart with this id, or an invalid id'),
  500: errorResponse('Unexpected store failure'),
};
const list = createRoute({
  method: 'get',
  path: '/charts',
  operationId: 'listCharts',
  request: { query: z.strictObject({ includeDeleted: z.literal('1').optional() }) },
  responses: {
    200: {
      description: 'Charts newest first and misnamed files',
      content: json(z.object({ charts: z.array(ChartMetaSchema), misnamed: z.array(z.string()) })),
    },
    400: errorResponse('Invalid query'),
    500: failure[500],
  },
});
const get = createRoute({
  method: 'get',
  path: '/charts/{id}',
  operationId: 'getChart',
  request: { params },
  responses: {
    200: {
      description: 'Metadata and project text',
      headers: { ETag: { schema: { type: 'string' } } },
      content: json(z.object({ meta: ChartMetaSchema, body: z.string() })),
    },
    ...failure,
  },
});
const meta = createRoute({
  method: 'get',
  path: '/charts/{id}/meta',
  operationId: 'getChartMeta',
  request: { params },
  responses: { 200: { description: 'Chart metadata', content: json(ChartMetaSchema) }, ...failure },
});
const put = createRoute({
  method: 'put',
  path: '/charts/{id}',
  operationId: 'putChart',
  description:
    'If-Match: "<revision>" checks a revision; If-None-Match: * requires a new chart. Internally, If-Match: * means an unconditional write, including missing or deleted charts (unlike RFC 9110). Without a precondition, only a missing chart can be created.',
  request: {
    params,
    headers: z.object({
      'if-match': z.string().optional(),
      'if-none-match': z.string().optional(),
    }),
    // zod-openapi 1.6.3 attaches no body validator to text/plain. parseProject owns parsing.
    body: { required: true, content: { 'text/plain': { schema: z.string() } } },
  },
  responses: {
    200: { description: 'Stored metadata', content: json(ChartMetaSchema) },
    400: errorResponse('Malformed or conflicting preconditions'),
    ...failure,
    409: errorResponse('An existing chart requires a precondition'),
    412: errorResponse('Revision changed or chart already exists'),
    413: errorResponse('Project exceeds 20 MB'),
    422: errorResponse('Invalid project'),
    507: errorResponse('Store is full'),
  },
});
const assistantSchema = z
  .object({
    sendRows: z.boolean(),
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
            ]),
            changes: z.array(
              z.object({ label: z.string(), operation: z.string(), ref: z.string().optional() }),
            ),
            error: z.string().optional(),
          }),
        ]),
      ),
    }),
  })
  .nullable()
  .openapi('AssistantRecord');
const getAssistant = createRoute({
  method: 'get',
  path: '/charts/{id}/assistant',
  operationId: 'getChartAssistant',
  request: { params },
  responses: {
    200: { description: 'Private assistant state, or null', content: json(assistantSchema) },
    ...failure,
  },
});
const putAssistant = createRoute({
  method: 'put',
  path: '/charts/{id}/assistant',
  operationId: 'putChartAssistant',
  request: {
    params,
    body: {
      required: true,
      content: json(
        z
          .unknown()
          .transform((value): AssistantRecord | null =>
            value === null ? null : parseAssistantRecord(value),
          )
          .openapi({ allOf: [{ $ref: '#/components/schemas/AssistantRecord' }] }),
      ),
    },
  },
  responses: {
    204: { description: 'Assistant state saved without changing the chart revision' },
    400: errorResponse('Malformed assistant record'),
    413: errorResponse('Request too large'),
    415: errorResponse('Expected JSON'),
    ...failure,
    507: errorResponse('Store is full'),
  },
});
const remove = createRoute({
  method: 'delete',
  path: '/charts/{id}',
  operationId: 'deleteChart',
  request: { params, query: z.strictObject({ at: timestamp }) },
  responses: {
    204: { description: 'Chart soft deleted' },
    400: errorResponse('Invalid deletion time'),
    ...failure,
    507: errorResponse('Store is full'),
  },
});
const restore = createRoute({
  method: 'post',
  path: '/charts/{id}/restore',
  operationId: 'restoreChart',
  request: { params },
  responses: {
    204: { description: 'Chart restored' },
    ...failure,
    409: errorResponse('Chart is already live'),
    507: errorResponse('Store is full'),
  },
});
const purge = createRoute({
  method: 'post',
  path: '/purge',
  operationId: 'purgeCharts',
  request: {
    body: {
      required: true,
      content: json(
        z.strictObject({
          before: z.number().finite(),
          keep: z.array(z.string().refine(isChartId)).optional(),
        }),
      ),
    },
  },
  responses: {
    200: {
      description: 'Number of charts purged',
      content: json(z.object({ purged: z.number() })),
    },
    400: errorResponse('Invalid purge options'),
    413: errorResponse('Request too large'),
    415: errorResponse('Expected JSON'),
    500: failure[500],
    507: errorResponse('Store is full'),
  },
});

function chartId(id: string): string {
  if (!isChartId(id)) throw new ChartNotFoundError(id);
  return id;
}

function precondition(
  match: string | undefined,
  none: string | undefined,
): number | null | undefined {
  if (match !== undefined && none !== undefined) throw new BadRequestError();
  if (none !== undefined) {
    if (none !== '*') throw new BadRequestError();
    return null;
  }
  // Our internal wildcard preserves ChartStore's unconditional puts, even on deleted charts.
  if (match === undefined || match === '*') return undefined;
  if (!/^"[0-9]+"$/.test(match)) throw new BadRequestError();
  const revision = Number(match.slice(1, -1));
  if (!Number.isSafeInteger(revision)) throw new BadRequestError();
  return revision;
}

/** A chart store whose metadata may be derived by the folder implementation. */
export type RouteStore = ChartStore &
  (
    | {
        readonly derivesMeta: true;
        put(
          record: { meta: Pick<ChartMeta, 'id'>; body: string },
          options?: PutOptions,
        ): Promise<ChartMeta>;
      }
    | { readonly derivesMeta?: false }
  ) & { misnamed?(): Promise<string[]> };

/** Builds chart routes with shared parsing, revision checks and error envelopes. */
export function chartRoutes(
  store: RouteStore,
  options: { now: () => number },
): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(list, async (c) =>
      c.json(
        {
          charts: await store.list({ includeDeleted: c.req.valid('query').includeDeleted === '1' }),
          misnamed: (await store.misnamed?.()) ?? [],
        },
        200,
      ),
    )
    .openapi(get, async (c) => {
      const id = chartId(c.req.valid('param').id);
      const record = await store.get(id);
      if (!record) throw new ChartNotFoundError(id);
      c.header('ETag', `"${record.meta.revision}"`);
      return c.json({ meta: record.meta, body: record.body }, 200);
    })
    .openapi(getAssistant, async (c) => {
      const id = chartId(c.req.valid('param').id);
      const record = await store.get(id);
      if (!record) throw new ChartNotFoundError(id);
      return c.json(record.assistant ?? null, 200);
    })
    .openapi(putAssistant, async (c) => {
      await store.putAssistant(chartId(c.req.valid('param').id), c.req.valid('json'));
      return c.body(null, 204);
    })
    .openapi(meta, async (c) => {
      const id = chartId(c.req.valid('param').id);
      const result = await store.getMeta(id);
      if (!result) throw new ChartNotFoundError(id);
      return c.json(result, 200);
    })
    .openapi(put, async (c) => {
      const id = chartId(c.req.valid('param').id);
      const body = await c.req.text();
      try {
        parseProject(body);
      } catch (cause) {
        if (cause instanceof SyntaxError)
          throw new ProjectFormatError('This is not a valid Studio project.', { cause });
        throw cause;
      }
      const headers = c.req.valid('header');
      const match = headers['if-match'];
      const none = headers['if-none-match'];
      let expectedRevision = precondition(match, none);
      const previous = await store.getMeta(id);
      if (match === undefined && none === undefined && previous)
        throw new StaleWriteError('Read the chart revision before saving it.', previous);
      if (match === undefined && none === undefined) expectedRevision = null;
      if (store.derivesMeta)
        return c.json(await store.put({ meta: { id }, body }, { expectedRevision }), 200);
      const meta = deriveMeta(id, body, previous, options.now());
      return c.json(await store.put({ meta, body }, { expectedRevision }), 200);
    })
    .openapi(remove, async (c) => {
      await store.delete(chartId(c.req.valid('param').id), c.req.valid('query').at);
      return c.body(null, 204);
    })
    .openapi(restore, async (c) => {
      const id = chartId(c.req.valid('param').id);
      const current = await store.getMeta(id);
      if (!current) throw new ChartNotFoundError(id);
      if (current.deletedAt === undefined)
        throw new StaleWriteError('This chart is already live.', current);
      await store.restore(id);
      return c.body(null, 204);
    })
    .openapi(purge, async (c) => {
      const { before, keep } = c.req.valid('json');
      return c.json({ purged: await store.purge(before, { keep }) }, 200);
    });
}
