/** Declares the signed-in member's profile, password and agent-token endpoints. */
import { createRoute, z } from '@hono/zod-openapi';
import { SignedOutError } from '@openstudio/library/errors';
import { createAgentToken, listAgentTokens, revokeAgentToken } from '../accounts/agent-tokens';
import type { AccountsDeps } from '../accounts/deps';
import { AccountInputError, checkPassword } from '../accounts/input';
import { organizationOnly, requirePasswords } from '../accounts/oidc/settings';
import { workspaceName } from '../accounts/setup';
import {
  findMember,
  hasPassword,
  MemberNotFoundError,
  renameMember,
  setPassword,
} from '../accounts/users';
import { recordRequest } from '../audit';
import { AppError, errorResponse, NotFoundError } from '../errors';
import { createRouter } from '../router';
import {
  accountBodyRefusals,
  accountRefusals,
  accountWriteRefusals,
  emptyQuery,
  jsonContent,
} from './openapi';

const profile = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    role: z.enum(['admin', 'member']),
    workspace: z.string().nullable(),
    passwords: z.boolean(),
    hasPassword: z.boolean(),
    csrf: z.string().optional(),
    version: z.string().optional(),
  })
  .openapi('AccountProfile');
const tokenInfo = z
  .object({
    id: z.string(),
    name: z.string(),
    createdAt: z.number(),
    lastUsedAt: z.number().nullable(),
    expiresAt: z.number().nullable(),
  })
  .openapi('AgentTokenInfo');
const get = createRoute({
  method: 'get',
  path: '/me',
  operationId: 'getMe',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Current profile', content: jsonContent(profile) },
    ...accountRefusals,
    404: errorResponse('Member no longer exists'),
  },
});
const rename = createRoute({
  method: 'put',
  path: '/me',
  operationId: 'renameMe',
  request: {
    query: emptyQuery,
    body: { required: true, content: jsonContent(z.strictObject({ name: z.string() })) },
  },
  responses: {
    200: { description: 'Renamed profile', content: jsonContent(profile) },
    ...accountBodyRefusals,
    404: errorResponse('Member no longer exists'),
  },
});
const password = createRoute({
  method: 'post',
  path: '/me/password',
  operationId: 'changeMyPassword',
  request: {
    query: emptyQuery,
    body: {
      required: true,
      content: jsonContent(
        z.strictObject({
          current: z.string(),
          next: z.string(),
        }),
      ),
    },
  },
  responses: {
    204: { description: 'Password changed; replacement session cookie returned' },
    ...accountBodyRefusals,
    403: errorResponse(
      'csrf: refresh the page and retry; forbidden: passwords are turned off on this server, or the member has none to replace',
    ),
    404: errorResponse('Member no longer exists'),
    429: errorResponse('Wait before checking the current password again'),
  },
});
const listTokens = createRoute({
  method: 'get',
  path: '/me/tokens',
  operationId: 'listMyTokens',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Tokens without their secrets', content: jsonContent(z.array(tokenInfo)) },
    ...accountRefusals,
  },
});
const createToken = createRoute({
  method: 'post',
  path: '/me/tokens',
  operationId: 'createMyToken',
  request: {
    query: emptyQuery,
    body: {
      required: true,
      content: jsonContent(
        z.strictObject({
          name: z.string(),
          expiresAt: z.number().finite().nullable(),
        }),
      ),
    },
  },
  responses: {
    201: {
      description: 'The token secret, shown once',
      content: jsonContent(z.object({ token: z.string(), info: tokenInfo })),
    },
    ...accountBodyRefusals,
  },
});
const deleteToken = createRoute({
  method: 'delete',
  path: '/me/tokens/{id}',
  operationId: 'revokeMyToken',
  request: {
    query: emptyQuery,
    params: z.strictObject({ id: z.string().regex(/^[a-f0-9]{32}$/) }),
  },
  responses: {
    204: { description: 'Token revoked' },
    ...accountWriteRefusals,
    404: errorResponse('No token with this id belongs to the member'),
  },
});

/**
 * Builds account endpoints; the accounts guard supplies the request member.
 * @throws Typed account, input and not-found refusals, or database and authentication failures.
 */
export function accountRoutes(deps: AccountsDeps, version: string) {
  const router = createRouter();
  router.route('/', profileRoutes(deps, version));
  router.route('/', passwordRoutes(deps));
  router.route('/', tokenRoutes(deps));
  return router;
}

/** Builds current-profile reads and renames.
 * @throws Typed account refusals or database and authentication failures.
 */
function profileRoutes(deps: AccountsDeps, version: string) {
  const router = createRouter();
  router.openapi(get, (c) => {
    c.header('Cache-Control', 'private, no-store');
    const demo = deps.site.editorPath ? { csrf: c.get('session')?.csrf, version } : {};
    return c.json(
      {
        ...currentMember(deps, c.get('member')?.id),
        ...profileContext(deps, c.get('member')?.id),
        ...demo,
      },
      200,
    );
  });
  router.openapi(rename, (c) => {
    const member = currentMember(deps, c.get('member')?.id);
    return c.json(
      {
        ...renameMember(deps.db, member.id, c.req.valid('json').name, deps.clock.now),
        ...profileContext(deps, member.id),
      },
      200,
    );
  });
  return router;
}

/** What the profile says beyond the member's own row.
 * @throws Database errors when the workspace or credential cannot be read.
 */
function profileContext(deps: AccountsDeps, id: string | undefined) {
  return {
    workspace: workspaceName(deps.db),
    passwords: !organizationOnly(deps),
    hasPassword: id !== undefined && hasPassword(deps.db, id),
  };
}

/** Builds password replacement with current-password verification, refused while passwords are off.
 * @throws Typed account refusals or database and authentication failures.
 */
function passwordRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(password, async (c) => {
    requirePasswords(deps);
    const member = currentMember(deps, c.get('member')?.id);
    const input = c.req.valid('json');
    checkNextPassword(input.next);
    if (!hasPassword(deps.db, member.id))
      throw new AppError(
        'forbidden',
        undefined,
        "You don't have a password here yet. Ask an admin for a reset link to set one.",
      );
    const checked = await deps.sessions.signIn({ email: member.email, password: input.current });
    if (checked.kind === 'wait') {
      c.header('Retry-After', String(checked.retryAfterSeconds));
      throw new AppError('too_many_requests');
    }
    if (checked.kind === 'mismatch')
      throw invalidField('current', "That isn't your current password.");
    await setPassword(
      { ...deps, accessChanged: deps.sessions.accessChanged, now: deps.clock.now },
      member.id,
      input.next,
    );
    recordRequest(deps, c, { action: 'password_changed' });
    const signedIn = await deps.sessions.signIn({ email: member.email, password: input.next });
    if (signedIn.kind !== 'signed-in') throw new AppError('internal');
    for (const cookie of signedIn.headers.getSetCookie())
      c.header('Set-Cookie', cookie, { append: true });
    return c.body(null, 204);
  });
  return router;
}

/** Builds owner-scoped agent-token endpoints.
 * @throws Typed account refusals or database and authentication failures.
 */
function tokenRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(listTokens, (c) => {
    const id = memberId(c.get('member')?.id);
    return c.json(listAgentTokens(deps.db, id), 200);
  });
  router.openapi(createToken, (c) => {
    const id = memberId(c.get('member')?.id);
    const input = c.req.valid('json');
    if (input.expiresAt !== null && input.expiresAt <= deps.clock.now())
      throw invalidField('expiresAt', 'Choose a time in the future.');
    const created = createAgentToken(deps.db, { ...input, userId: id }, deps.clock);
    recordRequest(deps, c, { action: 'agent_token_created', target: created.info.name });
    return c.json(created, 201);
  });
  router.openapi(deleteToken, (c) => {
    const id = memberId(c.get('member')?.id);
    const tokenId = c.req.valid('param').id;
    const revoked = listAgentTokens(deps.db, id).find((token) => token.id === tokenId);
    if (!revokeAgentToken(deps.db, id, tokenId)) throw new NotFoundError();
    recordRequest(deps, c, { action: 'agent_token_revoked', target: revoked?.name });
    return c.body(null, 204);
  });
  return router;
}

/** Requires the member supplied by the guard.
 * @throws {SignedOutError} When no member is on the request.
 */
function memberId(id: string | undefined): string {
  if (!id) throw new SignedOutError('Signed out. Sign in again to save.');
  return id;
}

/** Reads the latest profile rather than a cached session name.
 * @throws {SignedOutError} When no member is on the request.
 * @throws {MemberNotFoundError} When the member was removed.
 * @throws Database errors when the profile cannot be read.
 */
function currentMember(deps: AccountsDeps, id: string | undefined) {
  const key = memberId(id);
  const member = findMember(deps.db, key);
  if (!member) throw new MemberNotFoundError(key);
  return member;
}

/** Builds a field refusal for inputs outside the shared form fields. */
function invalidField(path: string, message: string): AppError {
  return new AppError('invalid_input', [{ path, message }], message);
}

/** Validates the replacement password using its request field name.
 * @throws {AppError} When the replacement password is outside the allowed length.
 */
function checkNextPassword(next: string): void {
  try {
    checkPassword(next);
  } catch (error) {
    if (!(error instanceof AccountInputError)) throw error;
    const refusal = invalidField('next', error.message);
    refusal.cause = error;
    throw refusal;
  }
}
