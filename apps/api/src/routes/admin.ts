/** Declares admin-only member management and invite endpoints. */
import { createRoute, z } from '@hono/zod-openapi';
import { ForbiddenError } from '@openstudio/library/errors';
import type { AccountsDeps } from '../accounts/deps';
import { checkEmail } from '../accounts/input';
import { createInvite, createReset, listOpenInvites, revokeInvite } from '../accounts/links';
import {
  changeRole,
  EmailTakenError,
  findMember,
  listMembers,
  MemberNotFoundError,
  removeMember,
} from '../accounts/users';
import { errorResponse, NotFoundError } from '../errors';
import { createRouter } from '../router';

const json = <T>(schema: T) => ({ 'application/json': { schema } });
const query = z.strictObject({});
const role = z.enum(['admin', 'member']);
const member = z
  .object({ id: z.string(), name: z.string(), email: z.string(), role })
  .openapi('Member');
const summary = member
  .extend({ createdAt: z.number(), lastActiveAt: z.number().nullable() })
  .openapi('MemberSummary');
const invite = z
  .object({
    id: z.string(),
    kind: z.enum(['invite', 'reset']),
    email: z.string().nullable(),
    role: role.nullable(),
    userId: z.string().nullable(),
    createdBy: z.string().nullable(),
    createdAt: z.number(),
    expiresAt: z.number(),
    usedAt: z.number().nullable(),
  })
  .openapi('AccountLink');
const params = z.strictObject({ id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) });
const failure = {
  400: errorResponse('Invalid input or query'),
  403: errorResponse('forbidden: only admins can manage members and invites'),
  401: errorResponse('signed_out: sign in again'),
  503: errorResponse('setup_required: complete server setup'),
  500: errorResponse('Unexpected account failure'),
};
const writeFailure = {
  ...failure,
  403: errorResponse(
    'csrf: refresh the page and retry; forbidden: only admins can manage members and invites',
  ),
};
const targetFailure = { ...writeFailure, 404: errorResponse('Member no longer exists') };
const list = createRoute({
  method: 'get',
  path: '/admin/members',
  operationId: 'listMembers',
  request: { query },
  responses: {
    200: { description: 'Members, admins first', content: json(z.array(summary)) },
    ...failure,
  },
});
const setRole = createRoute({
  method: 'put',
  path: '/admin/members/{id}/role',
  operationId: 'changeMemberRole',
  request: { query, params, body: { required: true, content: json(z.strictObject({ role })) } },
  responses: {
    200: { description: 'Updated member', content: json(member) },
    ...targetFailure,
    409: errorResponse('The server must keep an admin'),
    415: errorResponse('Expected application/json'),
  },
});
const remove = createRoute({
  method: 'delete',
  path: '/admin/members/{id}',
  operationId: 'removeMember',
  request: { query, params },
  responses: {
    204: { description: 'Member and access removed' },
    ...targetFailure,
    409: errorResponse('The server must keep an admin'),
  },
});
const reset = createRoute({
  method: 'post',
  path: '/admin/members/{id}/reset',
  operationId: 'resetMemberPassword',
  request: { query, params },
  responses: {
    201: {
      description: 'One-hour password reset link; access ended',
      content: json(z.object({ url: z.string(), expiresAt: z.number() })),
    },
    ...targetFailure,
  },
});
const listInvites = createRoute({
  method: 'get',
  path: '/admin/invites',
  operationId: 'listInvites',
  request: { query },
  responses: {
    200: { description: 'Open invites, newest first', content: json(z.array(invite)) },
    ...failure,
  },
});
const addInvite = createRoute({
  method: 'post',
  path: '/admin/invites',
  operationId: 'createInvite',
  request: {
    query,
    body: { required: true, content: json(z.strictObject({ email: z.string(), role })) },
  },
  responses: {
    201: {
      description: 'Invite and its one-time link',
      content: json(z.object({ url: z.string(), expiresAt: z.number(), invite })),
    },
    ...writeFailure,
    409: errorResponse('Email already belongs to a member'),
    415: errorResponse('Expected application/json'),
  },
});
const deleteInvite = createRoute({
  method: 'delete',
  path: '/admin/invites/{id}',
  operationId: 'revokeInvite',
  request: { query, params: z.strictObject({ id: z.string().regex(/^[a-f0-9]{32}$/) }) },
  responses: {
    204: { description: 'Invite revoked' },
    ...writeFailure,
    404: errorResponse('No invite with this id'),
  },
});

/**
 * Builds member and invite routes with an admin check before request validation.
 * @throws {ForbiddenError} When the request member is not an admin.
 * @throws Typed account and not-found refusals, or database and session notification failures.
 */
export function adminRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.use('/admin/*', async (c, next) => {
    if (c.get('member')?.role !== 'admin')
      throw new ForbiddenError('Your role does not allow this.');
    await next();
  });
  router.route('/', memberRoutes(deps));
  router.route('/', resetRoutes(deps));
  router.route('/', inviteRoutes(deps));
  return router;
}

/** Builds member listing, role changes and removal.
 * @throws Typed account refusals or database and session notification failures.
 */
function memberRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(list, (c) => c.json(listMembers(deps.db), 200));
  router.openapi(setRole, (c) =>
    c.json(
      changeRole(
        deps.db,
        c.req.valid('param').id,
        c.req.valid('json').role,
        deps.sessions.accessChanged,
      ),
      200,
    ),
  );
  router.openapi(remove, (c) => {
    removeMember(deps.db, c.req.valid('param').id, deps.sessions.accessChanged);
    return c.body(null, 204);
  });
  return router;
}

/** Builds reset-link creation and immediate access revocation.
 * @throws Typed account refusals or database and session notification failures.
 */
function resetRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(reset, (c) => {
    const id = c.req.valid('param').id;
    if (!findMember(deps.db, id)) throw new MemberNotFoundError(id);
    const { code, link } = createReset(
      deps.db,
      {
        userId: id,
        createdBy: c.get('member')?.id ?? '',
      },
      deps.clock,
    );
    deps.sessions.accessChanged(id);
    return c.json({ url: `${deps.site.origin}/reset/${code}`, expiresAt: link.expiresAt }, 201);
  });
  return router;
}

/** Builds open-invite listing, creation and revocation.
 * @throws Typed account refusals or database and session notification failures.
 */
function inviteRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(listInvites, (c) => c.json(listOpenInvites(deps.db, deps.clock.now()), 200));
  router.openapi(addInvite, (c) => {
    const input = c.req.valid('json');
    const email = checkEmail(input.email);
    if (listMembers(deps.db).some((member) => member.email.toLowerCase() === email))
      throw new EmailTakenError();
    const { code, link } = createInvite(
      deps.db,
      {
        email,
        role: input.role,
        createdBy: c.get('member')?.id ?? '',
      },
      deps.clock,
    );
    return c.json(
      { url: `${deps.site.origin}/invite/${code}`, expiresAt: link.expiresAt, invite: link },
      201,
    );
  });
  router.openapi(deleteInvite, (c) => {
    if (!revokeInvite(deps.db, c.req.valid('param').id)) throw new NotFoundError();
    return c.body(null, 204);
  });
  return router;
}
