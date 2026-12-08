/** Declares organization assistant configuration and administrator settings routes. */
import { createRoute, z } from '@hono/zod-openapi';
import { ORGANIZATION_PROVIDERS } from '@openstudio/assistant/proxy-wire';
import type { AccountsDeps } from '../accounts/deps';
import { errorResponse } from '../errors';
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

/** Builds the declared settings routes.
 * @throws {Error} Each handler throws until settings are implemented.
 */
export function assistantSettingsRoutes(_deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(getConfig, () => {
    throw new Error('not implemented');
  });
  router.openapi(getSettings, () => {
    throw new Error('not implemented');
  });
  router.openapi(putPolicy, () => {
    throw new Error('not implemented');
  });
  router.openapi(putKey, () => {
    throw new Error('not implemented');
  });
  router.openapi(deleteKey, () => {
    throw new Error('not implemented');
  });
  router.openapi(getCatalog, () => {
    throw new Error('not implemented');
  });
  router.openapi(putModels, () => {
    throw new Error('not implemented');
  });
  router.openapi(putLimit, () => {
    throw new Error('not implemented');
  });
  router.openapi(deleteLimit, () => {
    throw new Error('not implemented');
  });
  return router;
}
