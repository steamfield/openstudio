/** Declares chart resources and their private assistant subresource through the shared router. */

import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { ProjectFormatError } from '@openstudio/core/errors';
import { withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { parseProject, type StudioProject, savedFormatVersion } from '@openstudio/core/project';
import { type AssistantRecord, parseAssistantRecord } from '@openstudio/library/assistant-record';
import { isChartId } from '@openstudio/library/chart-id';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, ForbiddenError, StaleWriteError } from '@openstudio/library/errors';
import type { ChartMeta, ChartRecord, ChartStore, PutOptions } from '@openstudio/library/types';
import type { Member } from '../accounts/types';
import type { Attribution } from '../attribution/attribution';
import { BadRequestError, errorResponse } from '../errors';
import type { AgentEdit } from '../file-store/agent-edits';
import type { PersonParts } from '../file-store/person-parts';
import type { Publishing } from '../publish/service';
import { type AppEnv, createRouter } from '../router';
import { AssistantRecordSchema, ChartMetaSchema } from '../schemas/charts';
import { lastAgentEditRoutes } from './last-agent-edit';
import { jsonContent } from './openapi';

/**
 * The project text a PUT stores: the client's text byte for byte, unless it carries a bundled
 * map's boundaries or matched keys, or a map at a version before 3. Then only the stripped `spec`
 * and the `version` are replaced; every other field the client sent, `writtenBy` included, is
 * written as sent.
 * @throws {ProjectFormatError} When `text` is not a valid Studio project.
 */
function savedBody(text: string): string {
  let project: StudioProject;
  try {
    project = parseProject(text);
  } catch (cause) {
    if (cause instanceof SyntaxError)
      throw new ProjectFormatError('This is not a valid Studio project.', { cause });
    throw cause;
  }
  const sent = JSON.parse(text) as Record<string, unknown>;
  // Upgrade older envelopes carrying geography or a sequence before storing them.
  const version =
    sent.version === 2 || (sent.version === 3 && project.sequence)
      ? savedFormatVersion(project)
      : sent.version;
  if (withoutBundledGeometry(project) === project && sent.version === version) return text;
  // Strip the spec as the client wrote it, not as parsing normalized it.
  const { spec } = withoutBundledGeometry({ ...project, spec: sent.spec as StudioProject['spec'] });
  return JSON.stringify(spec) === JSON.stringify(sent.spec) && sent.version === version
    ? text
    : JSON.stringify({ ...sent, version, spec });
}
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
      content: jsonContent(
        z.object({ charts: z.array(ChartMetaSchema), misnamed: z.array(z.string()) }),
      ),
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
      content: jsonContent(z.object({ meta: ChartMetaSchema, body: z.string() })),
    },
    ...failure,
  },
});
const meta = createRoute({
  method: 'get',
  path: '/charts/{id}/meta',
  operationId: 'getChartMeta',
  request: { params },
  responses: {
    200: { description: 'Chart metadata', content: jsonContent(ChartMetaSchema) },
    ...failure,
  },
});
const put = createRoute({
  method: 'put',
  path: '/charts/{id}',
  operationId: 'putChart',
  description:
    'If-Match: "<revision>" checks a revision; If-None-Match: * requires a new chart. Internally, If-Match: * means an unconditional write, including missing or deleted charts (unlike RFC 9110). When revisions are required, an existing chart requires a quoted revision. Without a precondition, only a missing chart can be created.',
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
    200: { description: 'Stored metadata', content: jsonContent(ChartMetaSchema) },
    400: errorResponse('Malformed or conflicting preconditions'),
    ...failure,
    409: errorResponse('An existing chart requires a precondition'),
    412: errorResponse('Revision changed or chart already exists'),
    413: errorResponse('Project exceeds 20 MB'),
    422: errorResponse('Invalid project'),
    507: errorResponse('Store is full'),
  },
});
const getAssistant = createRoute({
  method: 'get',
  path: '/charts/{id}/assistant',
  operationId: 'getChartAssistant',
  request: { params },
  responses: {
    200: {
      description: 'Private assistant state, or null',
      content: jsonContent(AssistantRecordSchema),
    },
    400: errorResponse('The stored assistant record cannot be read'),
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
      content: jsonContent(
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
    409: errorResponse('Unpublish first'),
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
      content: jsonContent(
        z.strictObject({
          before: z.number().finite(),
          keep: z.array(z.string().refine(isChartId)).optional(),
          only: z.array(z.string().refine(isChartId)).optional(),
        }),
      ),
    },
  },
  responses: {
    200: {
      description: 'Number of charts purged',
      content: jsonContent(z.object({ purged: z.number() })),
    },
    400: errorResponse('Invalid purge options'),
    403: errorResponse('Only admins can purge deleted charts'),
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
  ) & {
    get(id: string, options?: { assistant: false }): Promise<ChartRecord | null>;
    misnamed?(): Promise<string[]>;
    /** The file store's remembered last agent batch; other stores remember none. */
    lastAgentEdit?(id: string): AgentEdit | null;
    /** What a person set since an agent last saved the chart; a store without it protects nothing. */
    personParts?(id: string): Promise<PersonParts>;
  };

/** Builds chart routes with shared parsing, revision checks and error envelopes. */
export function chartRoutes(
  store: RouteStore,
  options: {
    now: () => number;
    requireRevision?: boolean;
    attribution?: Attribution;
    publishing?: Publishing;
  },
): OpenAPIHono<AppEnv> {
  function requestStore(member: Member | null) {
    return options.attribution && member ? options.attribution.storeFor(store, member.id) : store;
  }

  return createRouter()
    .openapi(list, async (c) => {
      const s = requestStore(c.get('member'));
      return c.json(
        {
          charts: await s.list({ includeDeleted: c.req.valid('query').includeDeleted === '1' }),
          misnamed: (await s.misnamed?.()) ?? [],
        },
        200,
      );
    })
    .openapi(get, async (c) => {
      const s = requestStore(c.get('member'));
      const id = chartId(c.req.valid('param').id);
      const record = await s.get(id);
      if (!record) throw new ChartNotFoundError(id);
      c.header('ETag', `"${record.meta.revision}"`);
      return c.json({ meta: record.meta, body: record.body }, 200);
    })
    .openapi(getAssistant, async (c) => {
      const s = requestStore(c.get('member'));
      const id = chartId(c.req.valid('param').id);
      return c.json(await s.getAssistant(id), 200);
    })
    .openapi(putAssistant, async (c) => {
      const s = requestStore(c.get('member'));
      await s.putAssistant(chartId(c.req.valid('param').id), c.req.valid('json'));
      return c.body(null, 204);
    })
    .openapi(meta, async (c) => {
      const s = requestStore(c.get('member'));
      const id = chartId(c.req.valid('param').id);
      const result = await s.getMeta(id);
      if (!result) throw new ChartNotFoundError(id);
      return c.json(result, 200);
    })
    .openapi(put, async (c) => {
      const s = requestStore(c.get('member'));
      const id = chartId(c.req.valid('param').id);
      const body = savedBody(await c.req.text());
      const headers = c.req.valid('header');
      const match = headers['if-match'];
      const none = headers['if-none-match'];
      let expectedRevision = precondition(match, none);
      const previous = await s.getMeta(id);
      const missingPrecondition = match === undefined && none === undefined;
      if (previous && (missingPrecondition || (options.requireRevision && match === '*')))
        throw new StaleWriteError('Read the chart revision before saving it.', previous);
      if (missingPrecondition) expectedRevision = null;
      if (s.derivesMeta)
        return c.json(await s.put({ meta: { id }, body }, { expectedRevision }), 200);
      const meta = deriveMeta(id, body, previous, options.now());
      return c.json(await s.put({ meta, body }, { expectedRevision }), 200);
    })
    .openapi(remove, async (c) => {
      const s = requestStore(c.get('member'));
      const id = chartId(c.req.valid('param').id);
      const discard = () => s.delete(id, c.req.valid('query').at);
      if (options.publishing) await options.publishing.deleteChart(id, discard);
      else await discard();
      return c.body(null, 204);
    })
    .openapi(restore, async (c) => {
      const s = requestStore(c.get('member'));
      const id = chartId(c.req.valid('param').id);
      const current = await s.getMeta(id);
      if (!current) throw new ChartNotFoundError(id);
      if (current.deletedAt === undefined)
        throw new StaleWriteError('This chart is already live.', current);
      await s.restore(id);
      return c.body(null, 204);
    })
    .openapi(purge, async (c) => {
      const member = c.get('member');
      const s = requestStore(c.get('member'));
      if (member && member.role !== 'admin')
        throw new ForbiddenError('Only admins can purge deleted charts.');
      const { before, keep, only } = c.req.valid('json');
      return c.json({ purged: await s.purge(before, { keep, only }) }, 200);
    })
    .route('/', lastAgentEditRoutes(store, requestStore));
}
