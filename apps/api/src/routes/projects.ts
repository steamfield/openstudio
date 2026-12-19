/**
 * Declares library project resources and chart filing through the shared router. Handlers never
 * pass an actor themselves: in accounts mode the member-bound store from `Attribution.storeFor`
 * supplies it, and a shared-token request manages projects with the folder's full rights.
 */

import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { isChartId } from '@openstudio/library/chart-id';
import { ChartNotFoundError } from '@openstudio/library/errors';
import type { Member } from '../accounts/types';
import type { Attribution } from '../attribution/attribution';
import { errorResponse } from '../errors';
import { type AppEnv, createRouter } from '../router';
import {
  ChartProjectSchema,
  CreateProjectSchema,
  LibraryProjectSchema,
  ProjectPatchSchema,
  ProjectReceiptSchema,
} from '../schemas/projects';
import type { RouteStore } from './charts';
import { emptyQuery, jsonContent } from './openapi';

const params = z.object({ id: z.string() });
const bodyRefusals = {
  400: errorResponse('Malformed body or unknown field'),
  413: errorResponse('Request too large'),
  415: errorResponse('Expected JSON'),
};
const projectRefusals = {
  422: errorResponse('Invalid name or note, duplicate name, or missing project'),
  500: errorResponse('Unexpected store failure'),
  507: errorResponse('Store is full'),
};
const ownerRefusal = {
  403: errorResponse('Only the project creator or an admin can change this project'),
};

const list = createRoute({
  method: 'get',
  path: '/projects',
  operationId: 'listProjects',
  request: { query: emptyQuery },
  responses: {
    200: {
      description: 'Projects in name order, archived ones included',
      content: jsonContent(z.object({ projects: z.array(LibraryProjectSchema) })),
    },
    400: errorResponse('Unknown query key'),
    500: projectRefusals[500],
  },
});
const create = createRoute({
  method: 'post',
  path: '/projects',
  operationId: 'createProject',
  request: { body: { required: true, content: jsonContent(CreateProjectSchema) } },
  responses: {
    201: { description: 'The new project', content: jsonContent(LibraryProjectSchema) },
    ...bodyRefusals,
    ...projectRefusals,
  },
});
const update = createRoute({
  method: 'patch',
  path: '/projects/{id}',
  operationId: 'updateProject',
  request: { params, body: { required: true, content: jsonContent(ProjectPatchSchema) } },
  responses: {
    200: { description: 'The changed project', content: jsonContent(LibraryProjectSchema) },
    ...bodyRefusals,
    ...ownerRefusal,
    ...projectRefusals,
  },
});
const remove = createRoute({
  method: 'delete',
  path: '/projects/{id}',
  operationId: 'deleteProject',
  description:
    'Removes the project and unfiles its charts, which stay in the library. The receipt undoes this once through POST /projects/restore while the server keeps running.',
  request: { params, query: emptyQuery },
  responses: {
    200: { description: 'The undo receipt', content: jsonContent(ProjectReceiptSchema) },
    400: errorResponse('Unknown query key'),
    ...ownerRefusal,
    ...projectRefusals,
  },
});
const restore = createRoute({
  method: 'post',
  path: '/projects/restore',
  operationId: 'restoreProject',
  description:
    'Puts back a removed project with its id, creator, note and archive state. Charts are not refiled.',
  request: { body: { required: true, content: jsonContent(ProjectReceiptSchema) } },
  responses: {
    200: { description: 'The restored project', content: jsonContent(LibraryProjectSchema) },
    ...bodyRefusals,
    403: errorResponse('Only the project creator or an admin can restore this project'),
    422: errorResponse('Expired or used receipt, or a project now has the same name'),
    500: projectRefusals[500],
    507: projectRefusals[507],
  },
});
const move = createRoute({
  method: 'put',
  path: '/charts/{id}/project',
  operationId: 'moveChart',
  description:
    'Files a chart in a project, or unfiles it with null. The chart body and revision do not change.',
  request: { params, body: { required: true, content: jsonContent(ChartProjectSchema) } },
  responses: {
    204: { description: 'Chart filed' },
    ...bodyRefusals,
    404: errorResponse('No chart with this id, or an invalid id'),
    422: errorResponse('Missing or archived project'),
    500: projectRefusals[500],
    507: projectRefusals[507],
  },
});

/** Builds project routes over the request's member-bound store. */
export function projectRoutes(
  store: RouteStore,
  options: { attribution?: Attribution },
): OpenAPIHono<AppEnv> {
  function projectsFor(member: Member | null) {
    return (options.attribution && member ? options.attribution.storeFor(store, member.id) : store)
      .projects;
  }

  return createRouter()
    .openapi(list, async (c) => {
      return c.json({ projects: await projectsFor(c.get('member')).list() }, 200);
    })
    .openapi(create, async (c) => {
      const { name, note } = c.req.valid('json');
      return c.json(await projectsFor(c.get('member')).create({ name, note }), 201);
    })
    .openapi(update, async (c) => {
      const projects = projectsFor(c.get('member'));
      return c.json(await projects.update(c.req.valid('param').id, c.req.valid('json')), 200);
    })
    .openapi(remove, async (c) => {
      const receipt = await projectsFor(c.get('member')).remove(c.req.valid('param').id);
      return c.json({ receipt }, 200);
    })
    .openapi(restore, async (c) => {
      const { receipt } = c.req.valid('json');
      return c.json(await projectsFor(c.get('member')).restore(receipt), 200);
    })
    .openapi(move, async (c) => {
      const { id } = c.req.valid('param');
      if (!isChartId(id)) throw new ChartNotFoundError(id);
      const { projectId, undoFrom } = c.req.valid('json');
      await projectsFor(c.get('member')).move(id, projectId, undoFrom);
      return c.body(null, 204);
    });
}
