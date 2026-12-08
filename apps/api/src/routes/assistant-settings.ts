/** Declares organization assistant configuration and administrator settings routes. */
import { createRoute, z } from '@hono/zod-openapi';
import { ORGANIZATION_PROVIDERS } from '@openstudio/assistant/proxy-wire';
import { ForbiddenError } from '@openstudio/library/errors';
import type { AccountsDeps } from '../accounts/deps';
import { providerCatalog } from '../assistant-proxy/catalog';
import {
  assistantConfig,
  assistantSettings,
  clearMemberLimit,
  deleteProviderKey,
  putProviderKey,
  replaceAllowedModels,
  setMemberLimit,
  setPolicy,
} from '../assistant-proxy/settings';
import { errorResponse, NotFoundError } from '../errors';
import { createRouter } from '../router';
import {
  AllowedModel,
  AllowedModelsInput,
  AssistantConfig,
  AssistantPolicyInput,
  AssistantSettings,
  CatalogModel,
  MemberLimitInput,
  ProviderKeyInfo,
  ProviderKeyInput,
} from '../schemas/assistant';

const json = <T>(schema: T) => ({ 'application/json': { schema } });
const query = z.strictObject({});
const providerParam = z.strictObject({ provider: z.enum(ORGANIZATION_PROVIDERS) });
const memberParam = z.strictObject({ memberId: z.string().min(1) });
const failure = {
  400: errorResponse('Invalid input or query'),
  401: errorResponse('Sign in again'),
  500: errorResponse('Unexpected assistant failure'),
  503: errorResponse('Complete setup or enter the provider key again'),
};
const adminFailure = {
  ...failure,
  403: errorResponse('Only admins may manage assistant settings'),
};

const getConfig = createRoute({
  method: 'get',
  path: '/assistant',
  operationId: 'getAssistant',
  request: { query },
  responses: {
    200: { description: 'Assistant response', content: json(AssistantConfig) },
    ...failure,
  },
});

const getSettings = createRoute({
  method: 'get',
  path: '/admin/assistant',
  operationId: 'getAssistantSettings',
  request: { query },
  responses: {
    200: { description: 'Assistant response', content: json(AssistantSettings) },
    ...adminFailure,
  },
});

const putPolicy = createRoute({
  method: 'put',
  path: '/admin/assistant',
  operationId: 'setAssistantPolicy',
  request: { query, body: { required: true, content: json(AssistantPolicyInput) } },
  responses: {
    200: { description: 'Assistant response', content: json(AssistantSettings) },
    ...adminFailure,
    415: errorResponse('Expected application/json'),
  },
});

const putKey = createRoute({
  method: 'put',
  path: '/admin/assistant/keys/{provider}',
  operationId: 'putAssistantProviderKey',
  request: {
    query,
    params: providerParam,
    body: { required: true, content: json(ProviderKeyInput) },
  },
  responses: {
    200: { description: 'Assistant response', content: json(ProviderKeyInfo) },
    ...adminFailure,
    415: errorResponse('Expected application/json'),
    502: errorResponse('Provider did not answer'),
  },
});

const deleteKey = createRoute({
  method: 'delete',
  path: '/admin/assistant/keys/{provider}',
  operationId: 'deleteAssistantProviderKey',
  request: { query, params: providerParam },
  responses: {
    204: { description: 'Removed' },
    ...adminFailure,
    404: errorResponse('Resource not found'),
  },
});

const getCatalog = createRoute({
  method: 'get',
  path: '/admin/assistant/catalog/{provider}',
  operationId: 'getAssistantCatalog',
  request: { query, params: providerParam },
  responses: {
    200: { description: 'Assistant response', content: json(z.array(CatalogModel)) },
    ...adminFailure,
    404: errorResponse('Resource not found'),
    502: errorResponse('Provider did not answer'),
  },
});

const putModels = createRoute({
  method: 'put',
  path: '/admin/assistant/models',
  operationId: 'replaceAssistantModels',
  request: { query, body: { required: true, content: json(AllowedModelsInput) } },
  responses: {
    200: { description: 'Assistant response', content: json(z.array(AllowedModel)) },
    ...adminFailure,
    415: errorResponse('Expected application/json'),
  },
});

const putLimit = createRoute({
  method: 'put',
  path: '/admin/assistant/limits/{memberId}',
  operationId: 'setAssistantMemberLimit',
  request: {
    query,
    params: memberParam,
    body: { required: true, content: json(MemberLimitInput) },
  },
  responses: {
    200: {
      description: 'Assistant response',
      content: json(MemberLimitInput.extend({ memberId: z.string() })),
    },
    ...adminFailure,
    404: errorResponse('Resource not found'),
    415: errorResponse('Expected application/json'),
  },
});

const deleteLimit = createRoute({
  method: 'delete',
  path: '/admin/assistant/limits/{memberId}',
  operationId: 'clearAssistantMemberLimit',
  request: { query, params: memberParam },
  responses: {
    204: { description: 'Removed' },
    ...adminFailure,
    404: errorResponse('Resource not found'),
  },
});

/** Builds the declared settings routes with administrator checks before validation.
 * @throws {ForbiddenError} When a member tries to manage settings.
 * @throws Typed assistant, member and not-found refusals, or unexpected service failures.
 */
export function assistantSettingsRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.use('/admin/*', async (c, next) => {
    if (c.get('member')?.role !== 'admin')
      throw new ForbiddenError('Your role does not allow this.');
    await next();
  });
  router.openapi(getConfig, (c) => c.json(assistantConfig(deps.db), 200));
  router.openapi(getSettings, async (c) =>
    c.json(await assistantSettings(deps.db, deps.assistant.keyring), 200),
  );
  router.openapi(putPolicy, async (c) => {
    setPolicy(deps.db, c.req.valid('json'));
    return c.json(await assistantSettings(deps.db, deps.assistant.keyring), 200);
  });
  router.openapi(putKey, async (c) => {
    const member = c.get('member');
    if (!member) throw new ForbiddenError('Your role does not allow this.');
    return c.json(
      await putProviderKey(deps, c.req.valid('param').provider, c.req.valid('json').key, {
        by: member.id,
        signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(15_000)]),
      }),
      200,
    );
  });
  router.openapi(deleteKey, (c) => {
    if (!deleteProviderKey(deps.db, c.req.valid('param').provider)) throw new NotFoundError();
    return c.body(null, 204);
  });
  router.openapi(getCatalog, async (c) =>
    c.json(
      await providerCatalog(
        deps,
        c.req.valid('param').provider,
        AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(15_000)]),
      ),
      200,
    ),
  );
  router.openapi(putModels, (c) =>
    c.json(replaceAllowedModels(deps.db, c.req.valid('json').models), 200),
  );
  router.openapi(putLimit, (c) => {
    const { memberId } = c.req.valid('param');
    const { weeklyUsd } = c.req.valid('json');
    setMemberLimit(deps.db, memberId, weeklyUsd);
    return c.json({ memberId, weeklyUsd }, 200);
  });
  router.openapi(deleteLimit, (c) => {
    if (!clearMemberLimit(deps.db, c.req.valid('param').memberId)) throw new NotFoundError();
    return c.body(null, 204);
  });
  return router;
}
