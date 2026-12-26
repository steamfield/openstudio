/** Declares admin-only member management and invite endpoints. */
import { createRoute, z } from '@hono/zod-openapi';
import type { AccountsDeps } from '../accounts/deps';
import { checkEmail } from '../accounts/input';
import {
  createInvite,
  createReset,
  findInvite,
  listOpenInvites,
  revokeInvite,
} from '../accounts/links';
import { requirePasswords } from '../accounts/oidc/settings';
import {
  changeRole,
  EmailTakenError,
  findMember,
  listMembers,
  MemberNotFoundError,
  removeMember,
} from '../accounts/users';
import { recordRequest } from '../audit';
import { errorResponse, NotFoundError } from '../errors';
import { createRouter } from '../router';
import { accessRoutes } from './access-requests';
import { recordBackups } from './backups';
import {
  adminRefusals,
  adminTargetRefusals,
  adminWriteRefusals,
  emptyQuery,
  jsonContent,
} from './openapi';
import { requireAdmin } from './require-admin';
import { signInRoutes } from './sign-in';

const delivery = z.enum(['sent', 'failed']).optional();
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
const list = createRoute({
  method: 'get',
  path: '/admin/members',
  operationId: 'listMembers',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Members, admins first', content: jsonContent(z.array(summary)) },
    ...adminRefusals,
  },
});
const setRole = createRoute({
  method: 'put',
  path: '/admin/members/{id}/role',
  operationId: 'changeMemberRole',
  request: {
    query: emptyQuery,
    params,
    body: { required: true, content: jsonContent(z.strictObject({ role })) },
  },
  responses: {
    200: { description: 'Updated member', content: jsonContent(member) },
    ...adminTargetRefusals,
    409: errorResponse('The server must keep an admin'),
    415: errorResponse('Expected application/json'),
  },
});
const remove = createRoute({
  method: 'delete',
  path: '/admin/members/{id}',
  operationId: 'removeMember',
  request: { query: emptyQuery, params },
  responses: {
    204: { description: 'Member and access removed' },
    ...adminTargetRefusals,
    409: errorResponse('The server must keep an admin'),
  },
});
const reset = createRoute({
  method: 'post',
  path: '/admin/members/{id}/reset',
  operationId: 'resetMemberPassword',
  request: { query: emptyQuery, params },
  responses: {
    201: {
      description: 'One-hour password reset link; access ended',
      content: jsonContent(z.object({ url: z.string(), expiresAt: z.number(), delivery })),
    },
    ...adminTargetRefusals,
    403: errorResponse(
      'csrf: refresh the page and retry; forbidden: only admins can reset a password, and nobody can while passwords are turned off',
    ),
  },
});
const listInvites = createRoute({
  method: 'get',
  path: '/admin/invites',
  operationId: 'listInvites',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Open invites, newest first', content: jsonContent(z.array(invite)) },
    ...adminRefusals,
  },
});
const addInvite = createRoute({
  method: 'post',
  path: '/admin/invites',
  operationId: 'createInvite',
  request: {
    query: emptyQuery,
    body: { required: true, content: jsonContent(z.strictObject({ email: z.string(), role })) },
  },
  responses: {
    201: {
      description: 'Invite and its one-time link',
      content: jsonContent(z.object({ url: z.string(), expiresAt: z.number(), delivery, invite })),
    },
    ...adminWriteRefusals,
    409: errorResponse('Email already belongs to a member'),
    415: errorResponse('Expected application/json'),
  },
});
const deleteInvite = createRoute({
  method: 'delete',
  path: '/admin/invites/{id}',
  operationId: 'revokeInvite',
  request: {
    query: emptyQuery,
    params: z.strictObject({ id: z.string().regex(/^[a-f0-9]{32}$/) }),
  },
  responses: {
    204: { description: 'Invite revoked' },
    ...adminWriteRefusals,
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
  router.use('/admin/*', requireAdmin());
  // The backup route is mounted without the accounts services, so its line is written from here.
  router.use('/backups', recordBackups(deps));
  if (deps.site.editorPath) router.route('/', accessRoutes(deps));
  router.route('/', signInRoutes(deps));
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
  router.openapi(setRole, (c) => {
    const { id } = c.req.valid('param');
    const from = findMember(deps.db, id)?.role ?? null;
    const changed = changeRole(
      { db: deps.db, accessChanged: deps.sessions.accessChanged, now: deps.clock.now },
      id,
      c.req.valid('json').role,
    );
    if (from !== changed.role)
      recordRequest(deps, c, {
        action: 'role_changed',
        target: changed.email,
        detail: { from, to: changed.role },
      });
    return c.json(changed, 200);
  });
  router.openapi(remove, (c) => {
    const { id } = c.req.valid('param');
    const removed = findMember(deps.db, id);
    removeMember(deps.db, id, deps.sessions.accessChanged);
    recordRequest(deps, c, { action: 'member_removed', target: removed?.email });
    return c.body(null, 204);
  });
  return router;
}

/** Builds reset-link creation and immediate access revocation, refused while passwords are off.
 * @throws Typed account refusals or database and session notification failures.
 */
function resetRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(reset, async (c) => {
    requirePasswords(deps);
    const id = c.req.valid('param').id;
    const target = findMember(deps.db, id);
    if (!target) throw new MemberNotFoundError(id);
    const { code, link } = createReset(
      deps.db,
      {
        userId: id,
        createdBy: c.get('member')?.id ?? '',
      },
      deps.clock,
    );
    recordRequest(deps, c, { action: 'reset_link_created', target: target.email });
    deps.sessions.accessChanged(id);
    const url = `${deps.site.origin}/reset/${code}`;
    const expiresAt = link.expiresAt;
    const delivery = await deps.mail?.({ kind: 'reset', to: target.email, url, expiresAt });
    return c.json({ url, expiresAt, delivery }, 201);
  });
  return router;
}

/** Builds open-invite listing, creation and revocation.
 * @throws Typed account refusals or database and session notification failures.
 */
function inviteRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(listInvites, (c) => c.json(listOpenInvites(deps.db, deps.clock.now()), 200));
  router.openapi(addInvite, async (c) => {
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
    recordRequest(deps, c, {
      action: 'invite_created',
      target: email,
      detail: { role: input.role },
    });
    const url = `${deps.site.origin}/invite/${code}`;
    const expiresAt = link.expiresAt;
    const delivery = await deps.mail?.({ kind: 'invite', to: email, url, expiresAt });
    return c.json({ url, expiresAt, invite: link, delivery }, 201);
  });
  router.openapi(deleteInvite, (c) => {
    const { id } = c.req.valid('param');
    const revoked = findInvite(deps.db, id);
    if (!revokeInvite(deps.db, id)) throw new NotFoundError();
    recordRequest(deps, c, { action: 'invite_revoked', target: revoked?.email ?? undefined });
    return c.body(null, 204);
  });
  return router;
}
