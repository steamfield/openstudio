/** Declares organization assistant configuration and administrator settings routes. */
import { createRoute, z } from '@hono/zod-openapi';
import { ORGANIZATION_PROVIDERS } from '@openstudio/assistant/proxy-wire';
import { ForbiddenError } from '@openstudio/library/errors';
import type { Context } from 'hono';
import type { AccountsDeps } from '../accounts/deps';
import { findMember } from '../accounts/users';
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
import { type AssistantPolicy, readPolicy } from '../assistant-proxy/store';
import { type AuditEntry, recordRequest } from '../audit';
import { errorResponse, NotFoundError } from '../errors';
import { type AppEnv, createRouter } from '../router';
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
import { assistantAdminRefusals, assistantRefusals, emptyQuery, jsonContent } from './openapi';
import { requireAdmin } from './require-admin';

const providerParam = z.strictObject({ provider: z.enum(ORGANIZATION_PROVIDERS) });
const memberParam = z.strictObject({ memberId: z.string().min(1) });

const getConfig = createRoute({
  method: 'get',
  path: '/assistant',
  operationId: 'getAssistant',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Assistant response', content: jsonContent(AssistantConfig) },
    ...assistantRefusals,
  },
});

const getSettings = createRoute({
  method: 'get',
  path: '/admin/assistant',
  operationId: 'getAssistantSettings',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Assistant response', content: jsonContent(AssistantSettings) },
    ...assistantAdminRefusals,
  },
});

const putPolicy = createRoute({
  method: 'put',
  path: '/admin/assistant',
  operationId: 'setAssistantPolicy',
  request: {
    query: emptyQuery,
    body: { required: true, content: jsonContent(AssistantPolicyInput) },
  },
  responses: {
    200: { description: 'Assistant response', content: jsonContent(AssistantSettings) },
    ...assistantAdminRefusals,
    415: errorResponse('Expected application/json'),
  },
});

const putKey = createRoute({
  method: 'put',
  path: '/admin/assistant/keys/{provider}',
  operationId: 'putAssistantProviderKey',
  request: {
    query: emptyQuery,
    params: providerParam,
    body: { required: true, content: jsonContent(ProviderKeyInput) },
  },
  responses: {
    200: { description: 'Assistant response', content: jsonContent(ProviderKeyInfo) },
    ...assistantAdminRefusals,
    415: errorResponse('Expected application/json'),
    502: errorResponse('Provider did not answer'),
  },
});

const deleteKey = createRoute({
  method: 'delete',
  path: '/admin/assistant/keys/{provider}',
  operationId: 'deleteAssistantProviderKey',
  request: { query: emptyQuery, params: providerParam },
  responses: {
    204: { description: 'Removed' },
    ...assistantAdminRefusals,
    404: errorResponse('Resource not found'),
  },
});

const getCatalog = createRoute({
  method: 'get',
  path: '/admin/assistant/catalog/{provider}',
  operationId: 'getAssistantCatalog',
  request: { query: emptyQuery, params: providerParam },
  responses: {
    200: { description: 'Assistant response', content: jsonContent(z.array(CatalogModel)) },
    ...assistantAdminRefusals,
    404: errorResponse('Resource not found'),
    502: errorResponse('Provider did not answer'),
  },
});

const putModels = createRoute({
  method: 'put',
  path: '/admin/assistant/models',
  operationId: 'replaceAssistantModels',
  request: {
    query: emptyQuery,
    body: { required: true, content: jsonContent(AllowedModelsInput) },
  },
  responses: {
    200: { description: 'Assistant response', content: jsonContent(z.array(AllowedModel)) },
    ...assistantAdminRefusals,
    415: errorResponse('Expected application/json'),
  },
});

const putLimit = createRoute({
  method: 'put',
  path: '/admin/assistant/limits/{memberId}',
  operationId: 'setAssistantMemberLimit',
  request: {
    query: emptyQuery,
    params: memberParam,
    body: { required: true, content: jsonContent(MemberLimitInput) },
  },
  responses: {
    200: {
      description: 'Assistant response',
      content: jsonContent(MemberLimitInput.extend({ memberId: z.string() })),
    },
    ...assistantAdminRefusals,
    404: errorResponse('Resource not found'),
    415: errorResponse('Expected application/json'),
  },
});

const deleteLimit = createRoute({
  method: 'delete',
  path: '/admin/assistant/limits/{memberId}',
  operationId: 'clearAssistantMemberLimit',
  request: { query: emptyQuery, params: memberParam },
  responses: {
    204: { description: 'Removed' },
    ...assistantAdminRefusals,
    404: errorResponse('Resource not found'),
  },
});

/** The names of the policy settings a save changed, in a fixed order; empty when it changed none. */
function changedPolicy(before: AssistantPolicy, after: AssistantPolicy): string {
  const names = {
    enabled: before.enabled !== after.enabled,
    sendRows: before.sendRows !== after.sendRows,
    ownKeys: before.ownKeys !== after.ownKeys,
    defaultModel:
      before.defaultModel?.provider !== after.defaultModel?.provider ||
      before.defaultModel?.id !== after.defaultModel?.id,
    defaultWeeklyLimit: before.defaultWeeklyMicros !== after.defaultWeeklyMicros,
  };
  return Object.entries(names)
    .flatMap(([name, changed]) => (changed ? [name] : []))
    .join(',');
}

/** Builds the declared settings routes with administrator checks before validation.
 * @throws {ForbiddenError} When a member tries to manage settings.
 * @throws Typed assistant, member and not-found refusals, or unexpected service failures.
 */
export function assistantSettingsRoutes(deps: AccountsDeps) {
  const router = createRouter();
  const changed = (c: Context<AppEnv>, entry: Pick<AuditEntry, 'target' | 'detail'>) =>
    recordRequest(deps, c, { action: 'assistant_settings_changed', ...entry });
  router.use('/admin/*', requireAdmin());
  router.openapi(getConfig, (c) => c.json(assistantConfig(deps.db), 200));
  router.openapi(getSettings, async (c) =>
    c.json(await assistantSettings(deps.db, deps.assistant.keyring), 200),
  );
  router.openapi(putPolicy, async (c) => {
    const before = readPolicy(deps.db);
    setPolicy(deps.db, c.req.valid('json'));
    const setting = changedPolicy(before, readPolicy(deps.db));
    if (setting) changed(c, { detail: { setting } });
    return c.json(await assistantSettings(deps.db, deps.assistant.keyring), 200);
  });
  router.openapi(putKey, async (c) => {
    const member = c.get('member');
    if (!member) throw new ForbiddenError('Your role does not allow this.');
    const { provider } = c.req.valid('param');
    const saved = await putProviderKey(deps, provider, c.req.valid('json').key, {
      by: member.id,
      signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(15_000)]),
    });
    changed(c, { target: provider, detail: { setting: 'providerKey' } });
    return c.json(saved, 200);
  });
  router.openapi(deleteKey, (c) => {
    const { provider } = c.req.valid('param');
    if (!deleteProviderKey(deps.db, provider)) throw new NotFoundError();
    changed(c, { target: provider, detail: { setting: 'providerKey', removed: true } });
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
  router.openapi(putModels, (c) => {
    const saved = replaceAllowedModels(deps.db, c.req.valid('json').models);
    changed(c, { detail: { setting: 'models' } });
    return c.json(saved, 200);
  });
  router.openapi(putLimit, (c) => {
    const { memberId } = c.req.valid('param');
    const { weeklyUsd } = c.req.valid('json');
    setMemberLimit(deps.db, memberId, weeklyUsd);
    changed(c, {
      target: findMember(deps.db, memberId)?.email,
      detail: { setting: 'memberLimit' },
    });
    return c.json({ memberId, weeklyUsd }, 200);
  });
  router.openapi(deleteLimit, (c) => {
    const { memberId } = c.req.valid('param');
    if (!clearMemberLimit(deps.db, memberId)) throw new NotFoundError();
    changed(c, {
      target: findMember(deps.db, memberId)?.email,
      detail: { setting: 'memberLimit', removed: true },
    });
    return c.body(null, 204);
  });
  return router;
}
